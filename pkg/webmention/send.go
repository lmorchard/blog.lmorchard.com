package webmention

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const postTimeout = 15 * time.Second

// SendResult reports the outcome of notifying one target.
type SendResult struct {
	Pair   Pair
	Status int
	Err    error
	// NoEndpoint is true only when the target successfully served a 2xx page
	// that advertises no webmention endpoint. Callers treat this as terminal
	// and record it in the ledger. A fetch failure is reported via Err, not
	// here, so it stays retryable.
	NoEndpoint bool
}

// Send notifies the target of a webmention from source, discovering the
// target's endpoint first. It returns a SendResult describing what happened;
// only a nil Err with a 2xx status should be recorded in the ledger.
func Send(ctx context.Context, source, target string) SendResult {
	res := SendResult{Pair: Pair{Source: source, Target: target}}

	endpoint, err := DiscoverEndpoint(ctx, target)
	if err != nil {
		res.Err = fmt.Errorf("discover %s: %w", target, err)
		return res
	}
	if endpoint == "" {
		res.NoEndpoint = true
		return res
	}

	status, err := postMention(ctx, endpoint, source, target)
	res.Status = status
	res.Err = err
	return res
}

// postMention POSTs source+target to an endpoint as
// application/x-www-form-urlencoded, per the spec.
func postMention(ctx context.Context, endpoint, source, target string) (int, error) {
	u, err := validatePublicURL(ctx, endpoint)
	if err != nil {
		return 0, err
	}

	form := url.Values{}
	form.Set("source", source)
	form.Set("target", target)

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, u.String(),
		strings.NewReader(form.Encode()))
	if err != nil {
		return 0, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", userAgent)

	client := &http.Client{Timeout: postTimeout}
	resp, err := client.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	io.Copy(io.Discard, io.LimitReader(resp.Body, maxBodyBytes))

	// The spec: 200 or 202 means accepted. Other 2xx are treated as success
	// too, but anything else is an error the caller should retry later.
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return resp.StatusCode, fmt.Errorf("endpoint %s returned %d", endpoint, resp.StatusCode)
	}
	return resp.StatusCode, nil
}
