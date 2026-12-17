package webmention

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLedgerRoundTrip(t *testing.T) {
	path := filepath.Join(t.TempDir(), "sent.jsonl")

	l, err := NewLedger(path)
	if err != nil {
		t.Fatal(err)
	}
	if l.Len() != 0 {
		t.Fatalf("new ledger should be empty")
	}

	if !l.Append(Entry{Source: "s1", Target: "t1", Status: StatusOK}) {
		t.Fatal("first append should be new")
	}
	if l.Append(Entry{Source: "s1", Target: "t1", Status: StatusOK}) {
		t.Fatal("duplicate append should report false")
	}
	if !l.Append(Entry{Source: "s2", Target: "t2", Status: StatusSeed}) {
		t.Fatal("second pair should be new")
	}
	if l.Len() != 2 {
		t.Fatalf("expected 2 entries, got %d", l.Len())
	}
	if err := l.Save(); err != nil {
		t.Fatal(err)
	}

	// Reload and confirm both entries survive with their statuses.
	l2, err := NewLedger(path)
	if err != nil {
		t.Fatal(err)
	}
	if l2.Len() != 2 {
		t.Fatalf("expected 2 reloaded entries, got %d", l2.Len())
	}
	if !l2.Has("s1", "t1") || !l2.Has("s2", "t2") {
		t.Fatal("reloaded ledger missing pairs")
	}
	for _, e := range l2.Entries() {
		if e.Source == "s2" && e.Status != StatusSeed {
			t.Errorf("s2 status = %q, want %q", e.Status, StatusSeed)
		}
	}
}

func TestLedgerPrune(t *testing.T) {
	path := filepath.Join(t.TempDir(), "sent.jsonl")
	l, _ := NewLedger(path)
	l.Append(Entry{Source: "https://live/", Target: "https://a/"})
	l.Append(Entry{Source: "https://gone/", Target: "https://b/"})

	kept := map[string]struct{}{"https://live/": {}}
	removed := l.Prune(kept)
	if removed != 1 {
		t.Fatalf("expected 1 removed, got %d", removed)
	}
	if l.Has("https://gone/", "https://b/") {
		t.Error("pruned row still present")
	}
	if !l.Has("https://live/", "https://a/") {
		t.Error("live row was wrongly pruned")
	}
}

func TestLedgerMissingFileIsEmpty(t *testing.T) {
	l, err := NewLedger(filepath.Join(t.TempDir(), "does-not-exist.jsonl"))
	if err != nil {
		t.Fatalf("missing ledger must not error: %v", err)
	}
	if l.Len() != 0 {
		t.Fatal("missing ledger should be empty")
	}
}

func TestLedgerRejectsMalformedLine(t *testing.T) {
	path := filepath.Join(t.TempDir(), "bad.jsonl")
	os.WriteFile(path, []byte("{not json}\n"), 0644)
	if _, err := NewLedger(path); err == nil {
		t.Fatal("expected error on malformed ledger line")
	}
}
