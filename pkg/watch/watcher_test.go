package watch

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestWatcherDebounce(t *testing.T) {
	tmpDir := t.TempDir()

	ch := make(chan []string, 1)
	w, err := NewWatcher([]string{tmpDir}, 100*time.Millisecond, func(changed []string) {
		ch <- changed
	})
	if err != nil {
		t.Fatalf("NewWatcher failed: %v", err)
	}
	defer w.Close()

	w.Start()

	// Write a file
	testFile := filepath.Join(tmpDir, "test.md")
	if err := os.WriteFile(testFile, []byte("hello"), 0644); err != nil {
		t.Fatalf("failed to write test file: %v", err)
	}

	select {
	case changed := <-ch:
		if len(changed) == 0 {
			t.Errorf("expected changed files, got 0")
		}
	case <-time.After(2 * time.Second):
		t.Errorf("timed out waiting for watch event")
	}
}

// A directory the watcher cannot register must be named, not silently skipped,
// and the rest of the tree must keep working.
func TestWatcherReportsUnwatchableDirectory(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root bypasses directory permissions, so no registration can fail")
	}

	root := t.TempDir()
	ok := filepath.Join(root, "ok")
	locked := filepath.Join(root, "locked")
	for _, d := range []string{ok, locked} {
		if err := os.MkdirAll(d, 0755); err != nil {
			t.Fatalf("mkdir %s: %v", d, err)
		}
	}
	if err := os.Chmod(locked, 0000); err != nil {
		t.Fatalf("chmod locked: %v", err)
	}
	t.Cleanup(func() { _ = os.Chmod(locked, 0755) })

	ch := make(chan []string, 1)
	w, err := NewWatcher([]string{root}, 50*time.Millisecond, func(changed []string) {
		select {
		case ch <- changed:
		default:
		}
	})
	if err != nil {
		t.Fatalf("NewWatcher failed on a partially watchable tree: %v", err)
	}
	defer w.Close()

	// The root and ok/ register; locked/ must not be counted, because counting
	// an unwatched directory is what hid this failure in the first place.
	if got := w.WatchCount(); got != 2 {
		t.Fatalf("expected exactly the root and ok/ registered, got %d", got)
	}

	var named bool
	for _, p := range w.Problems() {
		if p.Path == locked {
			named = true
			break
		}
	}
	if !named {
		t.Fatalf("Problems() did not name %s: %+v", locked, w.Problems())
	}

	// The watchable subtree must still deliver events.
	w.Start()
	if err := os.WriteFile(filepath.Join(ok, "still-watched.md"), []byte("x"), 0644); err != nil {
		t.Fatalf("write: %v", err)
	}
	select {
	case <-ch:
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for a change in the watchable subtree")
	}
}

// A watcher that cannot watch anything must fail rather than run quietly.
func TestWatcherFailsWhenNothingCanBeWatched(t *testing.T) {
	missing := filepath.Join(t.TempDir(), "does-not-exist")

	w, err := NewWatcher([]string{missing}, 50*time.Millisecond, func([]string) {})
	if err == nil {
		w.Close()
		t.Fatal("expected an error when no directory can be watched")
	}
	if !strings.Contains(err.Error(), missing) {
		t.Fatalf("error should name the unwatchable root, got: %v", err)
	}
}

// Losing the underlying watcher must be reported instead of going quiet, and
// Close must not report it a second time.
func TestWatcherReportsStoppedChannels(t *testing.T) {
	root := t.TempDir()

	w, err := NewWatcher([]string{root}, 50*time.Millisecond, func([]string) {})
	if err != nil {
		t.Fatalf("NewWatcher failed: %v", err)
	}

	stopped := make(chan string, 2)
	w.SetOnStop(func(reason string) { stopped <- reason })
	w.Start()

	// Simulate the inotify/kqueue instance becoming unusable: the channels
	// close while the process keeps running and Close was never called.
	if err := w.fswatcher.Close(); err != nil {
		t.Fatalf("closing underlying watcher: %v", err)
	}

	select {
	case reason := <-stopped:
		if reason == "" {
			t.Error("expected a reason naming which channel closed")
		}
		if !strings.Contains(reason, "closed") {
			t.Errorf("reason should name a closed channel, got %q", reason)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("watch loop died without reporting it")
	}

	if !w.Dead() {
		t.Error("Dead() should report true after the channels closed")
	}
	if w.DeadReason() == "" {
		t.Error("DeadReason() should explain why watching stopped")
	}

	// An expected Close must not produce a second stop report.
	if err := w.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
	select {
	case reason := <-stopped:
		t.Fatalf("Close reported a stop it should have suppressed: %q", reason)
	case <-time.After(200 * time.Millisecond):
	}
}

// A scoped root watches that directory and nothing beside it, so a draft-sized
// scope does not pay for the whole archive.
func TestWatcherScopedRootExcludesSiblings(t *testing.T) {
	root := t.TempDir()
	draft := filepath.Join(root, "draft")
	archive := filepath.Join(root, "archive")
	for _, d := range []string{draft, archive} {
		if err := os.MkdirAll(d, 0755); err != nil {
			t.Fatalf("mkdir %s: %v", d, err)
		}
	}

	ch := make(chan []string, 4)
	w, err := NewWatcher([]string{draft}, 50*time.Millisecond, func(changed []string) {
		select {
		case ch <- changed:
		default:
		}
	})
	if err != nil {
		t.Fatalf("NewWatcher failed: %v", err)
	}
	defer w.Close()

	if got := w.WatchCount(); got != 1 {
		t.Fatalf("scoped watcher should register only the draft directory, got %d", got)
	}

	w.Start()

	// A change outside the scope must not wake the watcher.
	if err := os.WriteFile(filepath.Join(archive, "old-post.md"), []byte("x"), 0644); err != nil {
		t.Fatalf("write archive: %v", err)
	}
	select {
	case changed := <-ch:
		t.Fatalf("change outside the scope triggered a rebuild: %v", changed)
	case <-time.After(300 * time.Millisecond):
	}

	// A change inside the scope must.
	draftFile := filepath.Join(draft, "index.md")
	if err := os.WriteFile(draftFile, []byte("hello"), 0644); err != nil {
		t.Fatalf("write draft: %v", err)
	}
	select {
	case changed := <-ch:
		if len(changed) != 1 || changed[0] != draftFile {
			t.Fatalf("expected exactly %s, got %v", draftFile, changed)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for a change in the scoped path")
	}
}

func TestResolveRoots(t *testing.T) {
	def := []string{"content/posts", "content/pages"}

	tests := []struct {
		name     string
		explicit []string
		want     []string
	}{
		{"empty falls back to defaults", nil, def},
		{"blank values fall back", []string{"", "   "}, def},
		{"explicit wins", []string{"content/posts/2026/draft"}, []string{"content/posts/2026/draft"}},
		{"values are trimmed", []string{"  a  ", "b"}, []string{"a", "b"}},
		{"duplicates are dropped", []string{"a", "a", "b"}, []string{"a", "b"}},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := ResolveRoots(tc.explicit, def)
			if len(got) != len(tc.want) {
				t.Fatalf("got %v, want %v", got, tc.want)
			}
			for i := range got {
				if got[i] != tc.want[i] {
					t.Fatalf("got %v, want %v", got, tc.want)
				}
			}
		})
	}
}
