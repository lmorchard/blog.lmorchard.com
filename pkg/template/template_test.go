package template

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"blog-ssg/pkg/post"
)

func TestEmbeddedTemplatesAndEject(t *testing.T) {
	mgr, err := NewManager("")
	if err != nil {
		t.Fatalf("NewManager failed: %v", err)
	}

	p := &post.Post{
		Title: "Test Post",
		Date:  time.Date(2024, 5, 12, 12, 0, 0, 0, time.UTC),
		Path:  "2024/05/12/test-post",
		Year:  "2024",
		Month: "05",
		Day:   "12",
		Type:  "entry",
		HTML:  "<p>Hello from <strong>Go SSG</strong></p>",
		Tags:  []string{"go", "ssg"},
	}

	data := PostViewData{
		CommonData: CommonData{
			Site: SiteConfig{
				Title:   "blog.lmorchard.com",
				BaseURL: "",
				Author:  AuthorConfig{FullName: "Les Orchard"},
			},
			Page: PageMeta{
				Title: "Test Post",
			},
		},
		Post: p,
	}

	var buf bytes.Buffer
	if err := mgr.RenderPost(&buf, data); err != nil {
		t.Fatalf("RenderPost failed: %v", err)
	}

	out := buf.String()
	if !strings.Contains(out, "<title>Test Post - blog.lmorchard.com</title>") {
		t.Errorf("missing title in rendered output")
	}
	if !strings.Contains(out, "Hello from <strong>Go SSG</strong>") {
		t.Errorf("missing post HTML in rendered output")
	}

	// Test Eject
	tmpDir := t.TempDir()
	ejected, err := Eject(tmpDir, false)
	if err != nil {
		t.Fatalf("Eject failed: %v", err)
	}
	if len(ejected) == 0 {
		t.Fatalf("expected ejected files, got 0")
	}

	// Test disk override
	customBase := filepath.Join(tmpDir, "base.html")
	if err := os.WriteFile(customBase, []byte(`CUSTOM BASE: {{block "content" .}}{{end}}`), 0644); err != nil {
		t.Fatalf("failed to write custom base: %v", err)
	}

	customMgr, err := NewManager(tmpDir)
	if err != nil {
		t.Fatalf("NewManager with override failed: %v", err)
	}

	buf.Reset()
	if err := customMgr.RenderPost(&buf, data); err != nil {
		t.Fatalf("RenderPost with custom template failed: %v", err)
	}
	if !strings.HasPrefix(buf.String(), "CUSTOM BASE:") {
		t.Errorf("expected custom base prefix, got: %s", buf.String()[:30])
	}
}

func TestRenderPostDiscussions(t *testing.T) {
	mgr, err := NewManager("")
	if err != nil {
		t.Fatalf("NewManager failed: %v", err)
	}

	p := &post.Post{
		Title: "Fediverse Post",
		Date:  time.Date(2026, 12, 20, 12, 0, 0, 0, time.UTC),
		Path:  "2026/12/20/fediverse-post",
		Year:  "2026",
		Month: "12",
		Day:   "20",
		Type:  "entry",
		HTML:  "<p>Post body</p>",
		Discussions: map[string]string{
			"lobsters": "https://lobste.rs/s/abc123",
			"lemmy":    "https://lemmy.world/post/55660180",
			"mastodon": "https://gts.lmorchard.com/@blog/statuses/01MA5",
		},
	}

	data := PostViewData{
		CommonData: CommonData{
			Site: SiteConfig{
				Title:           "blog.lmorchard.com",
				AbsoluteBaseURL: "https://blog.lmorchard.com",
				Author:          AuthorConfig{FullName: "Les Orchard"},
			},
			Page: PageMeta{Title: "Fediverse Post"},
		},
		Post: p,
	}

	var buf bytes.Buffer
	if err := mgr.RenderPost(&buf, data); err != nil {
		t.Fatalf("RenderPost failed: %v", err)
	}
	out := buf.String()

	for _, want := range []string{
		`<post-discussions`,
		`url="https://blog.lmorchard.com/2026/12/20/fediverse-post/"`,
		`data-venue-mastodon="https://gts.lmorchard.com/@blog/statuses/01MA5"`,
		`data-venue-lemmy="https://lemmy.world/post/55660180"`,
		`data-venue-lobsters="https://lobste.rs/s/abc123"`,
		`>Mastodon</a>`,
		`>Lemmy</a>`,
		`>Lobste.rs</a>`,
	} {
		if !strings.Contains(out, want) {
			t.Errorf("expected rendered post to contain %q", want)
		}
	}

	idxMasto := strings.Index(out, ">Mastodon</a>")
	idxLemmy := strings.Index(out, ">Lemmy</a>")
	idxLobsters := strings.Index(out, ">Lobste.rs</a>")
	if !(idxMasto < idxLemmy && idxLemmy < idxLobsters) {
		t.Errorf("expected venue order Mastodon < Lemmy < Lobste.rs, got %d, %d, %d", idxMasto, idxLemmy, idxLobsters)
	}

	idxRemark := strings.Index(out, `id="remark42"`)
	idxDiscussions := strings.Index(out, `<post-discussions`)
	if idxRemark == -1 || idxDiscussions == -1 || idxRemark > idxDiscussions {
		t.Errorf("expected #remark42 before <post-discussions>, got %d vs %d", idxRemark, idxDiscussions)
	}
}
