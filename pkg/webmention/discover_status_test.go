package webmention

import (
	"io"
	"net/http"
	"net/url"
	"strings"
	"testing"
)

// TestEndpointFromResponseClassification is the safety property that makes
// noendpoint's terminality sound. Only a 2xx response that advertises no
// endpoint is a genuine "no endpoint" verdict. A non-2xx response is a failed
// fetch and must be reported as an error, so it stays retryable rather than
// being permanently recorded as "this site does not support webmentions".
//
// This exercises endpointFromResponse directly rather than going through
// DiscoverEndpoint: the live path is SSRF-guarded, which correctly refuses the
// loopback address a test server would bind to. Testing the classification in
// isolation keeps that guard fully intact.
func TestEndpointFromResponseClassification(t *testing.T) {
	cases := []struct {
		name    string
		status  int
		header  http.Header
		body    string
		wantEP  string
		wantErr bool
	}{
		{
			name:   "200 with HTML rel is found",
			status: http.StatusOK,
			body:   `<html><head><link rel="webmention" href="https://site.example/wm"></head></html>`,
			wantEP: "https://site.example/wm",
		},
		{
			name:   "200 with Link header is found",
			status: http.StatusOK,
			header: http.Header{"Link": []string{`<https://site.example/hdr>; rel="webmention"`}},
			body:   `<html></html>`,
			wantEP: "https://site.example/hdr",
		},
		{
			name:   "200 without rel is genuine no-endpoint",
			status: http.StatusOK,
			body:   `<html><body>just a page</body></html>`,
			wantEP: "",
		},
		{
			name:    "404 is a retryable error, not no-endpoint",
			status:  http.StatusNotFound,
			body:    `not found`,
			wantErr: true,
		},
		{
			name:    "429 rate-limit is a retryable error",
			status:  http.StatusTooManyRequests,
			body:    `slow down`,
			wantErr: true,
		},
		{
			name:    "503 is a retryable error",
			status:  http.StatusServiceUnavailable,
			body:    `down`,
			wantErr: true,
		},
		{
			name:    "500 is a retryable error",
			status:  http.StatusInternalServerError,
			body:    `oops`,
			wantErr: true,
		},
		{
			name:    "403 is a retryable error",
			status:  http.StatusForbidden,
			body:    `nope`,
			wantErr: true,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			base, _ := url.Parse("https://target.example/post")
			resp := &http.Response{
				StatusCode: tc.status,
				Header:     tc.header,
				Body:       io.NopCloser(strings.NewReader(tc.body)),
				Request:    &http.Request{URL: base},
			}
			if resp.Header == nil {
				resp.Header = http.Header{}
			}

			ep, err := endpointFromResponse(resp)

			if tc.wantErr {
				if err == nil {
					t.Fatalf("status %d: expected error, got nil (ep=%q)", tc.status, ep)
				}
				if ep != "" {
					t.Errorf("status %d: expected empty endpoint on error, got %q", tc.status, ep)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if ep != tc.wantEP {
				t.Errorf("endpoint = %q, want %q", ep, tc.wantEP)
			}
		})
	}
}
