package webmention

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// writePost creates a post source file, making parent dirs.
func writePost(t *testing.T, root, rel, body string) {
	t.Helper()
	p := filepath.Join(root, rel)
	if err := os.MkdirAll(filepath.Dir(p), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(body), 0644); err != nil {
		t.Fatal(err)
	}
}

func TestExtractPairsBundleAndSingleFile(t *testing.T) {
	dir := t.TempDir()
	posts := filepath.Join(dir, "posts")

	// A bundle post (index.md) with two external links and a self link.
	writePost(t, posts, "2026/2026-01-05-hello/index.md", `---
title: Hello
date: 2026-01-05
---
Check [Example](https://example.com/a) and [Other](https://other.test/b).
Also [ours](https://blog.lmorchard.com/2026/01/05/hello/).
`)

	// A single-file post with one external link.
	writePost(t, posts, "2025/2025-06-01.md", `---
title: Single
date: 2025-06-01
---
See [News](https://news.example.org/story).
`)

	res, err := ExtractPairs(posts, "https://blog.lmorchard.com")
	if err != nil {
		t.Fatal(err)
	}

	if res.PostCount != 2 {
		t.Fatalf("expected 2 posts, got %d", res.PostCount)
	}
	// 3 external (2 from bundle, 1 from single); the self-link is excluded.
	if len(res.Pairs) != 3 {
		t.Fatalf("expected 3 pairs, got %d: %+v", len(res.Pairs), res.Pairs)
	}

	// Sources must be canonical absolute URLs with trailing slash.
	wantSource := "https://blog.lmorchard.com/2026/01/05/hello/"
	found := false
	for _, p := range res.Pairs {
		if p.Source == wantSource && p.Target == "https://example.com/a" {
			found = true
		}
		if p.Source != wantSource && p.Source != "https://blog.lmorchard.com/2025/06/01/single/" {
			t.Errorf("unexpected source %q", p.Source)
		}
	}
	if !found {
		t.Errorf("expected pair %s -> https://example.com/a", wantSource)
	}
}

func TestExtractPairsSkipsDrafts(t *testing.T) {
	dir := t.TempDir()
	posts := filepath.Join(dir, "posts")

	writePost(t, posts, "2026/2026-01-05-draftpost/index.md", `---
title: Draft
date: 2026-01-05
draft: true
---
Link to [X](https://example.com/x).
`)
	res, err := ExtractPairs(posts, "https://blog.lmorchard.com")
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Pairs) != 0 {
		t.Fatalf("draft should produce no pairs, got %d", len(res.Pairs))
	}
	if res.SkippedDrafts != 1 {
		t.Fatalf("expected 1 skipped draft, got %d", res.SkippedDrafts)
	}
}

// TestWalkSetExcludesArchives is the load-bearing boundary test: the archive
// must never be enumerated, by source path.
func TestWalkSetExcludesArchives(t *testing.T) {
	dir := t.TempDir()
	posts := filepath.Join(dir, "posts")

	writePost(t, posts, "2026/2026-01-05-live/index.md", "---\ntitle: Live\ndate: 2026-01-05\n---\nbody\n")
	writePost(t, posts, "archives/2005/2005-04-25-old/index.md", "---\ntitle: Old\ndate: 2005-04-25\n---\nbody\n")
	writePost(t, posts, "archives/2003/2003-01-01-x.md", "---\ntitle: Old2\ndate: 2003-01-01\n---\nbody\n")

	files, err := WalkSet(posts)
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range files {
		if strings.Contains(f, "archives") {
			t.Errorf("walk set must not include archives, got %q", f)
		}
	}
	if len(files) != 1 {
		t.Fatalf("expected 1 walkable file, got %d: %v", len(files), files)
	}
}

func TestExternalLinksRelativeResolution(t *testing.T) {
	// A relative link resolves against the source and stays on-host (excluded);
	// a protocol-relative off-host link is included.
	got := externalLinks(
		`<a href="/2026/01/01/other/">rel</a><a href="//cdn.example.net/x">cdn</a>`,
		"https://blog.lmorchard.com/2026/01/05/post/",
		"blog.lmorchard.com",
	)
	if len(got) != 1 || got[0] != "https://cdn.example.net/x" {
		t.Fatalf("expected only the off-host cdn link, got %v", got)
	}
}
