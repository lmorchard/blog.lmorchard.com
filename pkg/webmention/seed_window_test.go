package webmention

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// writePost creates a bundle post under YEAR/YEAR-MM-DD-slug/index.md linking to
// each target, and returns the published source URL the extractor will derive.
func writeLinkedPost(t *testing.T, postsDir, date, slug string, targets ...string) string {
	t.Helper()
	year := date[:4]
	body := "---\ntitle: " + slug + "\ndate: " + date + "\n---\n"
	for _, tg := range targets {
		body += "[" + tg + "](" + tg + ")\n"
	}
	dir := filepath.Join(postsDir, year, date+"-"+slug)
	if err := os.MkdirAll(dir, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "index.md"), []byte(body), 0644); err != nil {
		t.Fatal(err)
	}
	return "https://blog.lmorchard.com/" + year + "/" + date[5:7] + "/" + date[8:10] + "/" + slug + "/"
}

// seedWindowOptions builds two posts, one old and one new, sharing one ledger.
func seedWindowOptions(t *testing.T) (Options, string, string) {
	t.Helper()
	root := t.TempDir()
	posts := filepath.Join(root, "posts")
	oldSource := writeLinkedPost(t, posts, "2020-03-04", "old", "https://old.example/a")
	newSource := writeLinkedPost(t, posts, "2026-01-05", "new", "https://new.example/b")

	return Options{
		PostsDir:   posts,
		BaseURL:    "https://blog.lmorchard.com",
		LedgerPath: filepath.Join(root, "webmentions", "sent.jsonl"),
	}, oldSource, newSource
}

func TestSeedCutoffLeavesRecentPostsUnseeded(t *testing.T) {
	opts, oldSource, newSource := seedWindowOptions(t)
	opts.SeedCutoff = time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC)

	res, err := Seed(opts)
	if err != nil {
		t.Fatalf("Seed: %v", err)
	}
	if res.Added != 1 || res.Recent != 1 {
		t.Fatalf("Added=%d Recent=%d, want 1 and 1", res.Added, res.Recent)
	}

	ledger, err := NewLedger(opts.LedgerPath)
	if err != nil {
		t.Fatal(err)
	}
	if !ledger.Has(oldSource, "https://old.example/a") {
		t.Error("old pair should be seeded")
	}
	if ledger.Has(newSource, "https://new.example/b") {
		t.Error("recent pair must stay unseeded so send can notify it")
	}
}

// TestSendNotifiesWhatSeedLeftRecent is the reported bug end to end: a post
// published around seed time must still be notified.
func TestSendNotifiesWhatSeedLeftRecent(t *testing.T) {
	opts, _, newSource := seedWindowOptions(t)
	opts.SeedCutoff = time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC)

	if _, err := Seed(opts); err != nil {
		t.Fatalf("Seed: %v", err)
	}

	var sent []string
	stubSend(t, func(_ context.Context, source, target string) SendResult {
		sent = append(sent, source+" "+target)
		return SendResult{Status: 202}
	})

	res, err := SendRun(context.Background(), opts)
	if err != nil {
		t.Fatalf("SendRun: %v", err)
	}
	if res.Sent != 1 {
		t.Fatalf("Sent=%d, want 1", res.Sent)
	}
	if len(sent) != 1 || sent[0] != newSource+" https://new.example/b" {
		t.Fatalf("sent %v, want only the recent pair", sent)
	}
}

func TestSeedCutoffZeroSeedsWholeWalkSet(t *testing.T) {
	opts, oldSource, newSource := seedWindowOptions(t)

	res, err := Seed(opts)
	if err != nil {
		t.Fatalf("Seed: %v", err)
	}
	if res.Added != 2 || res.Recent != 0 {
		t.Fatalf("Added=%d Recent=%d, want 2 and 0", res.Added, res.Recent)
	}

	ledger, err := NewLedger(opts.LedgerPath)
	if err != nil {
		t.Fatal(err)
	}
	if !ledger.Has(oldSource, "https://old.example/a") || !ledger.Has(newSource, "https://new.example/b") {
		t.Error("a zero cutoff must keep the pre-#86 behaviour and seed every pair")
	}
}

func TestUnseedReleasesOnlySeedRowsInWindow(t *testing.T) {
	root := t.TempDir()
	ledgerPath := filepath.Join(root, "sent.jsonl")

	ledger, err := NewLedger(ledgerPath)
	if err != nil {
		t.Fatal(err)
	}
	pairs := []Entry{
		// Old seed row: stays, it is the historic boundary.
		{Source: "https://blog.lmorchard.com/2019/01/02/old/", Target: "https://a.example", Status: StatusSeed},
		// Recent seed row: the bug. Released so send notifies it.
		{Source: "https://blog.lmorchard.com/2026/12/18/w51/", Target: "https://b.example", Status: StatusSeed},
		// Recent ok row: really notified. Releasing it would duplicate.
		{Source: "https://blog.lmorchard.com/2026/12/19/ok/", Target: "https://c.example", Status: StatusOK},
		// Recent noendpoint row: a deliberate verdict, must survive.
		{Source: "https://blog.lmorchard.com/2026/12/20/ne/", Target: "https://d.example", Status: StatusNoEndpoint},
	}
	for _, e := range pairs {
		ledger.Append(e)
	}
	if err := ledger.Save(); err != nil {
		t.Fatal(err)
	}

	opts := Options{LedgerPath: ledgerPath}
	since := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)

	if _, err := Unseed(opts, since); err != nil {
		t.Fatalf("Unseed: %v", err)
	}

	after, err := NewLedger(ledgerPath)
	if err != nil {
		t.Fatal(err)
	}
	if after.Len() != 3 {
		t.Fatalf("ledger has %d rows, want 3", after.Len())
	}
	if after.Has("https://blog.lmorchard.com/2026/12/18/w51/", "https://b.example") {
		t.Error("recent seed row should have been released")
	}
	if !after.Has("https://blog.lmorchard.com/2019/01/02/old/", "https://a.example") {
		t.Error("old seed row should have been kept")
	}
	if !after.Has("https://blog.lmorchard.com/2026/12/19/ok/", "https://c.example") {
		t.Error("ok row must be kept")
	}
	if !after.Has("https://blog.lmorchard.com/2026/12/20/ne/", "https://d.example") {
		t.Error("noendpoint row must be kept")
	}
}

func TestUnseedDryRunWritesNothing(t *testing.T) {
	root := t.TempDir()
	ledgerPath := filepath.Join(root, "sent.jsonl")

	ledger, err := NewLedger(ledgerPath)
	if err != nil {
		t.Fatal(err)
	}
	ledger.Append(Entry{
		Source: "https://blog.lmorchard.com/2026/12/18/w51/",
		Target: "https://b.example",
		Status: StatusSeed,
	})
	if err := ledger.Save(); err != nil {
		t.Fatal(err)
	}
	before, err := os.ReadFile(ledgerPath)
	if err != nil {
		t.Fatal(err)
	}

	opts := Options{LedgerPath: ledgerPath, DryRun: true}
	res, err := Unseed(opts, time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatalf("Unseed: %v", err)
	}
	if res.Removed != 1 || res.Changed {
		t.Fatalf("Removed=%d Changed=%v, want 1 and false", res.Removed, res.Changed)
	}

	after, err := os.ReadFile(ledgerPath)
	if err != nil {
		t.Fatal(err)
	}
	if string(before) != string(after) {
		t.Error("a dry run must not rewrite the ledger")
	}
}

func TestSourceDateReadsCanonicalPaths(t *testing.T) {
	cases := []struct {
		source string
		want   string
		ok     bool
	}{
		{"https://blog.lmorchard.com/2026/12/18/w51/", "2026-12-18", true},
		{"https://blog.lmorchard.com/1999/01/02/x/", "1999-01-02", true},
		{"https://blog.lmorchard.com/about/", "", false},
		{"https://blog.lmorchard.com/2026/12/x/", "", false},
	}
	for _, c := range cases {
		got, ok := sourceDate(c.source)
		if ok != c.ok {
			t.Errorf("sourceDate(%q) ok=%v, want %v", c.source, ok, c.ok)
			continue
		}
		if !ok {
			continue
		}
		if g := got.Format("2006-01-02"); g != c.want {
			t.Errorf("sourceDate(%q) = %s, want %s", c.source, g, c.want)
		}
	}
}
