package template

import (
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"
)

// spritePath is the sprite as served; the file on disk is the same name under
// content/public. Tests run from pkg/template, so the tree is two levels up.
func spriteFile(t *testing.T) string {
	t.Helper()
	return filepath.Join("..", "..", "content", "public", filepath.FromSlash(IconSpritePath))
}

var (
	symbolRe = regexp.MustCompile(`<symbol id="([^"]+)"`)
	// {{icon .Site.BaseURL "rss"}} and also plain {{icon "rss"}} shapes; the
	// quoted name is what matters.
	iconCallRe = regexp.MustCompile(`\{\{icon\s+[^}]*?"([a-z0-9-]+)"`)
)

func TestIconRendersSpriteReference(t *testing.T) {
	got := string(Icon("https://blog.example.com", "rss"))
	want := `<svg class="icon" aria-hidden="true" focusable="false"><use href="https://blog.example.com/img/icons.svg#i-rss"></use></svg>`
	if got != want {
		t.Fatalf("Icon output:\n got %q\nwant %q", got, want)
	}

	// A trailing slash on the base URL must not double up.
	if got := string(Icon("https://blog.example.com/", "rss")); strings.Contains(got, "com//img") {
		t.Fatalf("Icon doubled the base URL slash: %q", got)
	}
}

func TestIconSpriteDefinesEveryName(t *testing.T) {
	raw, err := os.ReadFile(spriteFile(t))
	if err != nil {
		t.Fatalf("read sprite: %v", err)
	}
	defined := map[string]bool{}
	for _, m := range symbolRe.FindAllStringSubmatch(string(raw), -1) {
		defined[m[1]] = true
	}
	if len(defined) == 0 {
		t.Fatal("sprite defines no <symbol> elements")
	}

	var missing []string
	for _, name := range IconNames {
		if !defined["i-"+name] {
			missing = append(missing, name)
		}
	}
	if len(missing) > 0 {
		sort.Strings(missing)
		t.Fatalf("IconNames without a <symbol>: %v", missing)
	}

	var unlisted []string
	for id := range defined {
		name := strings.TrimPrefix(id, "i-")
		if !hasIconName(name) {
			unlisted = append(unlisted, name)
		}
	}
	if len(unlisted) > 0 {
		sort.Strings(unlisted)
		t.Fatalf("sprite symbols missing from IconNames: %v", unlisted)
	}
}

func TestTemplatesReferenceKnownIconsOnly(t *testing.T) {
	// Both the site's templates/ directory and the embedded defaults ship
	// {{icon}} calls; a typo in either renders an empty <use>.
	dirs := []string{
		filepath.Join("..", "..", "templates"),
		"embedded",
	}
	seen := 0
	for _, dir := range dirs {
		entries, err := os.ReadDir(dir)
		if err != nil {
			t.Fatalf("read %s: %v", dir, err)
		}
		for _, e := range entries {
			if e.IsDir() || !strings.HasSuffix(e.Name(), ".html") {
				continue
			}
			raw, err := os.ReadFile(filepath.Join(dir, e.Name()))
			if err != nil {
				t.Fatalf("read %s/%s: %v", dir, e.Name(), err)
			}
			for _, m := range iconCallRe.FindAllStringSubmatch(string(raw), -1) {
				seen++
				if !hasIconName(m[1]) {
					t.Errorf("%s/%s references unknown icon %q", dir, e.Name(), m[1])
				}
			}
		}
	}
	if seen == 0 {
		t.Fatal("found no {{icon}} calls; the templates or the pattern regressed")
	}
}

func TestTemplatesHaveNoFontAwesomeLeft(t *testing.T) {
	// The Font Awesome web font is gone from content/public/vendor, so any
	// leftover `class="fa fa-…"` renders a blank space.
	dirs := []string{
		filepath.Join("..", "..", "templates"),
		"embedded",
	}
	for _, dir := range dirs {
		entries, err := os.ReadDir(dir)
		if err != nil {
			t.Fatalf("read %s: %v", dir, err)
		}
		for _, e := range entries {
			if e.IsDir() || !strings.HasSuffix(e.Name(), ".html") {
				continue
			}
			raw, err := os.ReadFile(filepath.Join(dir, e.Name()))
			if err != nil {
				t.Fatalf("read %s/%s: %v", dir, e.Name(), err)
			}
			for i, line := range strings.Split(string(raw), "\n") {
				if strings.Contains(line, "fa fa-") || strings.Contains(line, "FontAwesome") {
					t.Errorf("%s/%s:%d still uses Font Awesome: %s", dir, e.Name(), i+1, strings.TrimSpace(line))
				}
			}
		}
	}
}

func hasIconName(name string) bool {
	for _, known := range IconNames {
		if known == name {
			return true
		}
	}
	return false
}
