package post

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/PuerkitoBio/goquery"
)

func TestComponentRegistryCustomHandler(t *testing.T) {
	reg := NewComponentRegistry()
	reg.Register("note-box", func(el *goquery.Selection, ctx ComponentContext) error {
		title := el.AttrOr("title", "Note")
		inner, _ := el.Html()
		el.ReplaceWithHtml(`<div class="note-box" data-path="` + ctx.PostPath + `"><strong>` + title + `</strong>` + inner + `</div>`)
		return nil
	})

	doc, err := goquery.NewDocumentFromReader(strings.NewReader(`<p>Intro</p><note-box title="Heads Up"><p>Body</p></note-box>`))
	if err != nil {
		t.Fatal(err)
	}

	if err := reg.Process(doc, ComponentContext{PostPath: "2026/11/27/test"}); err != nil {
		t.Fatalf("Process failed: %v", err)
	}

	out, _ := doc.Find("body").Html()
	if !strings.Contains(out, `<div class="note-box" data-path="2026/11/27/test"><strong>Heads Up</strong><p>Body</p></div>`) {
		t.Fatalf("unexpected custom element expansion:\n%s", out)
	}
	if strings.Contains(out, "<note-box") {
		t.Fatalf("expected <note-box> tag to be replaced, got:\n%s", out)
	}
}

func TestPullQuoteComponentMarkdownAndAttributes(t *testing.T) {
	tmpDir := t.TempDir()
	postFile := filepath.Join(tmpDir, "2026-11-27-pullquote-component.md")
	content := `---
title: Pull Quote Component Test
---

Lead paragraph.

<pull-quote>
"My basement is not an industrial feedlot."
</pull-quote>

First paragraph wrapping around right pull quote.

<pull-quote side="left" cite="Ada Lovelace">

*"A second quote with **bold** markdown."*

</pull-quote>

Second paragraph wrapping around left pull quote.

## Next Section

Outside wrapper.
`
	if err := os.WriteFile(postFile, []byte(content), 0644); err != nil {
		t.Fatal(err)
	}

	posts, err := ParsePostFile(postFile, "https://example.com")
	if err != nil {
		t.Fatalf("ParsePostFile failed: %v", err)
	}
	if len(posts) != 1 {
		t.Fatalf("expected 1 post, got %d", len(posts))
	}

	html := posts[0].HTML
	if strings.Contains(html, "<pull-quote") || strings.Contains(html, "</pull-quote>") {
		t.Fatalf("expected <pull-quote> tags to be expanded at build time, got:\n%s", html)
	}
	if !strings.Contains(html, `<div class="pullquote-flow"><aside class="pullquote">`) {
		t.Fatalf("expected right pullquote wrapped in .pullquote-flow, got:\n%s", html)
	}
	if !strings.Contains(html, `<div class="pullquote-flow"><aside class="pullquote left">`) {
		t.Fatalf("expected left pullquote wrapped in .pullquote-flow, got:\n%s", html)
	}
	if !strings.Contains(html, `<cite>Ada Lovelace</cite>`) {
		t.Fatalf("expected cite element in output, got:\n%s", html)
	}
	if !strings.Contains(html, `<strong>bold</strong>`) {
		t.Fatalf("expected inline markdown inside <pull-quote> to render, got:\n%s", html)
	}
	idxHeading := strings.Index(html, `<h2 id="next-section"`)
	idxLastClose := strings.LastIndex(html, "</div>")
	if idxHeading == -1 || idxLastClose == -1 || idxLastClose > idxHeading {
		t.Fatalf("expected .pullquote-flow to close before next heading, got:\n%s", html)
	}
}
