package webmention

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// stubSend replaces sendFn for the duration of a test.
func stubSend(t *testing.T, fn func(ctx context.Context, source, target string) SendResult) {
	t.Helper()
	prev := sendFn
	sendFn = fn
	t.Cleanup(func() { sendFn = prev })
}

// setupSendRun builds a posts dir with one post linking to the given targets,
// and returns Options pointing at a temp ledger.
func setupSendRun(t *testing.T, targets ...string) Options {
	t.Helper()
	root := t.TempDir()
	posts := filepath.Join(root, "posts")

	body := "---\ntitle: T\ndate: 2026-01-05\n---\n"
	for _, tg := range targets {
		body += "[" + tg + "](" + tg + ")\n"
	}
	p := filepath.Join(posts, "2026", "2026-01-05-post", "index.md")
	if err := os.MkdirAll(filepath.Dir(p), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(body), 0644); err != nil {
		t.Fatal(err)
	}

	return Options{
		PostsDir:   posts,
		BaseURL:    "https://blog.lmorchard.com",
		LedgerPath: filepath.Join(root, "webmentions", "sent.jsonl"),
	}
}

// TestNoEndpointIsRecordedAndSkipped covers the whole point of the change: a
// target with no endpoint is recorded once, then skipped on the next run
// rather than re-polled.
func TestNoEndpointIsRecordedAndSkipped(t *testing.T) {
	opts := setupSendRun(t, "https://no-endpoint.example/a", "https://has-endpoint.example/b")

	var calls []string
	stubSend(t, func(_ context.Context, _, target string) SendResult {
		calls = append(calls, target)
		if target == "https://no-endpoint.example/a" {
			return SendResult{NoEndpoint: true}
		}
		return SendResult{Status: 202}
	})

	// First run: both pairs are new. One records noendpoint, one records ok.
	res, err := SendRun(context.Background(), opts)
	if err != nil {
		t.Fatal(err)
	}
	if res.NoEndpoint != 1 {
		t.Errorf("first run NoEndpoint = %d, want 1", res.NoEndpoint)
	}
	if res.Sent != 1 {
		t.Errorf("first run Sent = %d, want 1", res.Sent)
	}
	if !res.Changed {
		t.Error("first run should report ledger changed")
	}
	if len(calls) != 2 {
		t.Fatalf("first run made %d send calls, want 2", len(calls))
	}

	// Ledger must now hold both rows, with distinct statuses.
	led, err := NewLedger(opts.LedgerPath)
	if err != nil {
		t.Fatal(err)
	}
	if led.Len() != 2 {
		t.Fatalf("ledger has %d rows, want 2", led.Len())
	}
	byKey := map[string]Entry{}
	for _, e := range led.Entries() {
		byKey[e.Key()] = e
	}
	ne := byKey["https://blog.lmorchard.com/2026/01/05/post/ https://no-endpoint.example/a"]
	if ne.Status != StatusNoEndpoint {
		t.Errorf("noendpoint row status = %q, want %q", ne.Status, StatusNoEndpoint)
	}
	if ne.CheckedAt == "" {
		t.Error("noendpoint row should carry checked_at")
	}
	ok := byKey["https://blog.lmorchard.com/2026/01/05/post/ https://has-endpoint.example/b"]
	if ok.Status != StatusOK || ok.SentAt == "" {
		t.Errorf("ok row = %+v, want status=ok with sent_at", ok)
	}

	// Second run: nothing new, and crucially NO send calls — the noendpoint
	// target must not be re-polled.
	calls = nil
	res2, err := SendRun(context.Background(), opts)
	if err != nil {
		t.Fatal(err)
	}
	if len(calls) != 0 {
		t.Errorf("second run made %d send calls, want 0 (noendpoint should be skipped): %v", len(calls), calls)
	}
	if res2.NoEndpoint != 0 || res2.Sent != 0 {
		t.Errorf("second run should do nothing, got sent=%d noendpoint=%d", res2.Sent, res2.NoEndpoint)
	}
	if res2.AlreadyKnown != 2 {
		t.Errorf("second run AlreadyKnown = %d, want 2", res2.AlreadyKnown)
	}
	if res2.Changed {
		t.Error("second run should not change the ledger")
	}
}

// TestFailedSendIsRetried confirms a transient failure is NOT recorded, so it
// retries on the next run — the behaviour that makes noendpoint's terminality
// safe to distinguish.
func TestFailedSendIsRetried(t *testing.T) {
	opts := setupSendRun(t, "https://flaky.example/x")

	calls := 0
	stubSend(t, func(_ context.Context, _, _ string) SendResult {
		calls++
		return SendResult{Err: os.ErrDeadlineExceeded}
	})

	res, err := SendRun(context.Background(), opts)
	if err != nil {
		t.Fatal(err)
	}
	if res.Failed != 1 {
		t.Errorf("Failed = %d, want 1", res.Failed)
	}
	if res.Changed {
		t.Error("a failure must not write the ledger")
	}
	led, _ := NewLedger(opts.LedgerPath)
	if led.Len() != 0 {
		t.Fatalf("ledger should be empty after failure, has %d rows", led.Len())
	}

	// Next run retries the same pair.
	if _, err := SendRun(context.Background(), opts); err != nil {
		t.Fatal(err)
	}
	if calls != 2 {
		t.Errorf("expected the failed pair to be retried (2 calls), got %d", calls)
	}
}

// TestNoEndpointRoundTrips verifies the new status and field survive a
// save/reload cycle, since the ledger is a committed artifact.
func TestNoEndpointRoundTrips(t *testing.T) {
	path := filepath.Join(t.TempDir(), "sent.jsonl")
	l, _ := NewLedger(path)
	l.Append(Entry{
		Source:    "s",
		Target:    "t",
		Status:    StatusNoEndpoint,
		CheckedAt: "2026-12-19T00:00:00Z",
	})
	if err := l.Save(); err != nil {
		t.Fatal(err)
	}

	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	// checked_at must be present in the serialized form.
	if !strings.Contains(string(raw), "checked_at") {
		t.Errorf("serialized ledger missing checked_at: %s", raw)
	}

	l2, err := NewLedger(path)
	if err != nil {
		t.Fatal(err)
	}
	e := l2.Entries()[0]
	if e.Status != StatusNoEndpoint || e.CheckedAt != "2026-12-19T00:00:00Z" {
		t.Errorf("round-trip lost data: %+v", e)
	}
}
