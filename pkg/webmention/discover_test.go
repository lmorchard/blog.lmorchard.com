package webmention

import (
	"net"
	"net/url"
	"testing"
)

// TestSSRFBlockedRanges is the security-critical test: every non-public range
// must be refused. This is the guard that stands between a stranger's URL and
// the tailnet (issue #81).
func TestSSRFBlockedRanges(t *testing.T) {
	blocked := []string{
		"127.0.0.1",
		"127.1.2.3",
		"10.1.2.3",
		"172.16.5.5",
		"192.168.123.200",
		"169.254.169.254", // cloud metadata
		"100.64.0.1",      // CGNAT / tailnet
		"0.0.0.0",
		"224.0.0.1",
		"::1",
		"fc00::1",
		"fe80::1",
	}
	for _, s := range blocked {
		ip := net.ParseIP(s)
		if ip == nil {
			t.Fatalf("bad test IP %q", s)
		}
		if !isBlockedIP(ip) {
			t.Errorf("%s should be blocked", s)
		}
	}

	public := []string{"8.8.8.8", "1.1.1.1", "93.184.216.34", "2606:2800:220:1:248:1893:25c8:1946"}
	for _, s := range public {
		ip := net.ParseIP(s)
		if isBlockedIP(ip) {
			t.Errorf("%s should be allowed", s)
		}
	}

	// IPv4-mapped IPv6 forms of private addresses must still be blocked —
	// this is why we do NOT list ::ffff:0:0/96 itself (it would match all
	// IPv4). Go normalizes the mapped form, so the IPv4 entries catch these.
	for _, s := range []string{"::ffff:127.0.0.1", "::ffff:10.0.0.1", "::ffff:169.254.169.254"} {
		ip := net.ParseIP(s)
		if !isBlockedIP(ip) {
			t.Errorf("%s (IPv4-mapped private) should be blocked", s)
		}
	}
}

func TestValidatePublicURLRejectsSchemes(t *testing.T) {
	ctx := t.Context()
	for _, raw := range []string{
		"file:///etc/passwd",
		"gopher://example.com",
		"ftp://example.com",
	} {
		if _, err := validatePublicURL(ctx, raw); err == nil {
			t.Errorf("%s should be rejected", raw)
		}
	}
}

func TestValidatePublicURLLiteralIP(t *testing.T) {
	ctx := t.Context()
	if _, err := validatePublicURL(ctx, "http://192.168.1.1/webmention"); err == nil {
		t.Error("private literal IP should be rejected")
	}
	if _, err := validatePublicURL(ctx, "http://8.8.8.8/webmention"); err != nil {
		t.Errorf("public literal IP should be allowed: %v", err)
	}
}

func TestEndpointFromHeader(t *testing.T) {
	base := mustURL(t, "https://example.com/post/")
	cases := []struct {
		name   string
		header string
		want   string
	}{
		{"absolute", `<https://example.com/wm>; rel="webmention"`, "https://example.com/wm"},
		{"relative", `</wm>; rel="webmention"`, "https://example.com/wm"},
		{"with other params", `<https://example.com/wm>; rel="webmention"; title="x"`, "https://example.com/wm"},
		{"multiple rels", `<https://example.com/wm>; rel="webmention alternate"`, "https://example.com/wm"},
		{"no match", `<https://example.com/wm>; rel="pingback"`, ""},
		{"substring must not match", `<https://example.com/wm>; rel="webmention-thing"`, ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := endpointFromHeader([]string{tc.header}, base)
			if got != tc.want {
				t.Errorf("got %q, want %q", got, tc.want)
			}
		})
	}
}

func TestEndpointFromHTML(t *testing.T) {
	base := mustURL(t, "https://example.com/post/")

	body := []byte(`<html><head>
<link rel="webmention" href="https://example.com/endpoint">
</head><body></body></html>`)
	got, err := endpointFromHTML(body, base)
	if err != nil {
		t.Fatal(err)
	}
	if got != "https://example.com/endpoint" {
		t.Errorf("got %q", got)
	}
}

func TestEndpointFromHTMLBaseHref(t *testing.T) {
	base := mustURL(t, "https://example.com/post/")
	body := []byte(`<html><head><base href="https://other.example/">
<link rel="webmention" href="/wm">
</head></html>`)
	got, err := endpointFromHTML(body, base)
	if err != nil {
		t.Fatal(err)
	}
	if got != "https://other.example/wm" {
		t.Errorf("base href not honored, got %q", got)
	}
}

func TestEndpointFromHTMLAbsoluteRel(t *testing.T) {
	base := mustURL(t, "https://example.com/")
	body := []byte(`<a rel="webmention" href="https://third.example/w">w</a>`)
	got, err := endpointFromHTML(body, base)
	if err != nil {
		t.Fatal(err)
	}
	if got != "https://third.example/w" {
		t.Errorf("got %q", got)
	}
}

func mustURL(t *testing.T, raw string) *url.URL {
	t.Helper()
	u, err := url.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	return u
}
