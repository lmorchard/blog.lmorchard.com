package webmention

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/PuerkitoBio/goquery"
)

const (
	fetchTimeout = 15 * time.Second
	maxBodyBytes = 1 << 20 // 1 MiB — enough for a page's <head> and links
	maxRedirects = 5
	userAgent    = "blog.lmorchard.com-webmention/0.1 (+https://blog.lmorchard.com)"
	acceptHTML   = "text/html,application/xhtml+xml"
)

// blockedNets are the address ranges a discovery/verification fetch must never
// reach. A webmention endpoint is discovered by fetching an arbitrary,
// attacker-supplied URL — on a host that sits on a private tailnet, that makes
// SSRF the sharpest edge in this feature (issue #81). This is not optional.
var blockedNets = func() []*net.IPNet {
	cidrs := []string{
		"0.0.0.0/8",      // "this network"
		"10.0.0.0/8",     // RFC1918 private
		"100.64.0.0/10",  // CGNAT (tailnet range, too)
		"127.0.0.0/8",    // loopback
		"169.254.0.0/16", // link-local incl. 169.254.169.254 metadata
		"172.16.0.0/12",  // RFC1918 private
		"192.0.0.0/24",   // IETF protocol assignments
		"192.168.0.0/16", // RFC1918 private
		"198.18.0.0/15",  // benchmarking
		"224.0.0.0/4",    // multicast
		"240.0.0.0/4",    // reserved
		"::1/128",        // IPv6 loopback
		"fc00::/7",       // IPv6 unique local
		"fe80::/10",      // IPv6 link-local
		// Deliberately NOT "::ffff:0:0/96" (IPv4-mapped IPv6): it would match
		// every IPv4 address, since Go normalizes a 4-byte IPv4 to its mapped
		// 16-byte form when matching a 16-byte net — blocking all public IPv4.
		// It is also unnecessary: an IPv4-mapped address like ::ffff:127.0.0.1
		// normalizes to 127.0.0.1 and is caught by the 127.0.0.0/8 entry above.
	}
	nets := make([]*net.IPNet, 0, len(cidrs))
	for _, c := range cidrs {
		if _, n, err := net.ParseCIDR(c); err == nil {
			nets = append(nets, n)
		}
	}
	return nets
}()

// isBlockedIP reports whether an IP falls in a range we refuse to fetch.
func isBlockedIP(ip net.IP) bool {
	if ip == nil {
		return true
	}
	for _, n := range blockedNets {
		if n.Contains(ip) {
			return true
		}
	}
	return false
}

// validatePublicURL rejects a URL whose host is or resolves to a non-public
// address. It checks every resolved address (a hostname can resolve to both a
// public and a private IP) and only passes when all are public.
func validatePublicURL(ctx context.Context, raw string) (*url.URL, error) {
	u, err := url.Parse(raw)
	if err != nil {
		return nil, fmt.Errorf("parse url: %w", err)
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return nil, fmt.Errorf("refusing non-http(s) scheme %q", u.Scheme)
	}
	host := u.Hostname()
	if host == "" {
		return nil, fmt.Errorf("url has no host")
	}

	// A literal IP is checked directly; a hostname is resolved and every
	// answer must be public.
	if ip := net.ParseIP(host); ip != nil {
		if isBlockedIP(ip) {
			return nil, fmt.Errorf("refusing non-public address %s", ip)
		}
		return u, nil
	}

	addrs, err := net.DefaultResolver.LookupIPAddr(ctx, host)
	if err != nil {
		return nil, fmt.Errorf("resolve %q: %w", host, err)
	}
	if len(addrs) == 0 {
		return nil, fmt.Errorf("host %q resolved to no addresses", host)
	}
	for _, a := range addrs {
		if isBlockedIP(a.IP) {
			return nil, fmt.Errorf("host %q resolves to non-public address %s", host, a.IP)
		}
	}
	return u, nil
}

// safeFetch retrieves a URL with SSRF protection applied to the initial URL
// and to every redirect hop. It returns the response body (capped) and the
// final URL after redirects.
func safeFetch(ctx context.Context, raw string) ([]byte, *url.URL, error) {
	client := &http.Client{
		Timeout: fetchTimeout,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= maxRedirects {
				return fmt.Errorf("stopped after %d redirects", maxRedirects)
			}
			// Re-validate every hop: a public host can redirect to a private one.
			if _, err := validatePublicURL(req.Context(), req.URL.String()); err != nil {
				return fmt.Errorf("redirect blocked: %w", err)
			}
			return nil
		},
	}

	// Validate the first hop before issuing the request.
	u, err := validatePublicURL(ctx, raw)
	if err != nil {
		return nil, nil, err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return nil, nil, err
	}
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Accept", acceptHTML)

	resp, err := client.Do(req)
	if err != nil {
		return nil, nil, err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBodyBytes))
	if err != nil {
		return nil, nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, resp.Request.URL, fmt.Errorf("fetch %s: status %d", u, resp.StatusCode)
	}

	return body, resp.Request.URL, nil
}

// DiscoverEndpoint finds a target's webmention endpoint per the spec: an HTML
// <link rel="webmention"> or <a rel="webmention">, or a Link: response header
// with rel="webmention".
//
// It returns ("", nil) ONLY for a genuine "no endpoint advertised" verdict — a
// 2xx response whose body and headers declare no webmention endpoint. Any
// non-2xx response (404, 403, 429, 503, ...) is returned as an ERROR, not as
// "no endpoint": those are frequently transient, and callers treat the empty
// verdict as terminal (it is recorded in the ledger and never re-checked). A
// rate-limited or briefly-broken site must stay retryable rather than be
// permanently branded as not supporting webmentions.
func DiscoverEndpoint(ctx context.Context, target string) (string, error) {
	u, err := validatePublicURL(ctx, target)
	if err != nil {
		return "", err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Accept", acceptHTML)

	client := &http.Client{
		Timeout: fetchTimeout,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= maxRedirects {
				return fmt.Errorf("stopped after %d redirects", maxRedirects)
			}
			if _, err := validatePublicURL(req.Context(), req.URL.String()); err != nil {
				return fmt.Errorf("redirect blocked: %w", err)
			}
			return nil
		},
	}

	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	return endpointFromResponse(resp)
}

// endpointFromResponse applies the webmention discovery rules to a fetched
// response, split out from DiscoverEndpoint so the classification is testable
// without a network or an SSRF exemption.
//
// A non-2xx response is returned as an ERROR, not as "no endpoint": those are
// frequently transient, and callers treat the empty verdict as terminal (it is
// recorded in the ledger and never re-checked). A rate-limited or
// briefly-broken site must stay retryable rather than be permanently branded
// as not supporting webmentions. Only a 2xx response with no advertised
// endpoint returns ("", nil) — the genuine "no endpoint" verdict.
func endpointFromResponse(resp *http.Response) (string, error) {
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("discover %s: status %d", resp.Request.URL, resp.StatusCode)
	}

	// 1. Link: header (may repeat, comma-separated).
	if ep := endpointFromHeader(resp.Header.Values("Link"), resp.Request.URL); ep != "" {
		return ep, nil
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBodyBytes))
	if err != nil {
		return "", err
	}

	// 2. HTML rel="webmention" (link or anchor).
	return endpointFromHTML(body, resp.Request.URL)
}

// endpointFromHeader parses Link: header values for rel="webmention".
func endpointFromHeader(values []string, base *url.URL) string {
	for _, v := range values {
		for _, part := range strings.Split(v, ",") {
			part = strings.TrimSpace(part)
			if part == "" {
				continue
			}
			// Format: <uri>; rel="webmention"; ...
			lt := strings.Index(part, "<")
			gt := strings.Index(part, ">")
			if lt != 0 || gt < 0 {
				continue
			}
			uri := part[lt+1 : gt]
			params := part[gt+1:]
			if !relMatches(params, "webmention") {
				continue
			}
			if ep, err := resolveURL(base, uri); err == nil {
				return ep
			}
		}
	}
	return ""
}

// relMatches reports whether a Link header's parameters declare exactly the
// given rel. Exact matching matters: a naive substring check would match
// rel="webmention-something" or a rel buried in another parameter.
func relMatches(params, want string) bool {
	for _, p := range strings.Split(params, ";") {
		p = strings.TrimSpace(p)
		if !strings.HasPrefix(strings.ToLower(p), "rel=") {
			continue
		}
		val := strings.Trim(p[len("rel="):], `"' `)
		for _, r := range strings.Fields(val) {
			if strings.EqualFold(r, want) {
				return true
			}
		}
	}
	return false
}

// endpointFromHTML finds rel="webmention" in <link> or <a> elements, honoring
// <base href> via goquery's document base handling.
func endpointFromHTML(body []byte, base *url.URL) (string, error) {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(string(body)))
	if err != nil {
		return "", err
	}

	// Honor an explicit <base href> if present.
	resolveBase := base
	if href, ok := doc.Find("base[href]").First().Attr("href"); ok {
		if hb, err := resolveURL(base, strings.TrimSpace(href)); err == nil {
			// resolveURL returns a string; re-parse for use as base.
			if pu, perr := url.Parse(hb); perr == nil {
				resolveBase = pu
			}
		}
	}

	var endpoint string
	doc.Find("link[rel], a[rel]").EachWithBreak(func(_ int, s *goquery.Selection) bool {
		rel, _ := s.Attr("rel")
		if !strings.Contains(strings.ToLower(rel), "webmention") {
			return true
		}
		// Both <link> and <a> use href.
		href, ok := s.Attr("href")
		if !ok || strings.TrimSpace(href) == "" {
			return true
		}
		ep, err := resolveURL(resolveBase, strings.TrimSpace(href))
		if err != nil {
			return true
		}
		endpoint = ep
		return false
	})

	return endpoint, nil
}

// resolveURL resolves a possibly-relative reference against a base URL.
func resolveURL(base *url.URL, ref string) (string, error) {
	if base == nil {
		return "", fmt.Errorf("no base URL")
	}
	u, err := url.Parse(ref)
	if err != nil {
		return "", err
	}
	return base.ResolveReference(u).String(), nil
}
