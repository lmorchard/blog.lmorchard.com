package webmention

import (
	"fmt"
	"io/fs"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"

	"blog-ssg/pkg/post"
	"github.com/PuerkitoBio/goquery"
)

// Pair is a single (source, target) link relationship — the unit of a
// webmention. Source is the canonical published URL of one of our posts;
// Target is an external URL that post links to.
type Pair struct {
	Source string `json:"source"`
	Target string `json:"target"`
}

// Key returns the stable identity of a pair, used for ledger membership.
func (p Pair) Key() string {
	return p.Source + " " + p.Target
}

// ExtractResult is the outcome of walking the publishing corpus.
type ExtractResult struct {
	Pairs     []Pair
	PostCount int
	// SkippedDrafts counts posts excluded because they are drafts.
	SkippedDrafts int
}

// WalkSet enumerates the post source files that are eligible to send
// webmentions, WITHOUT ever descending into the archive.
//
// Archives are excluded by SOURCE PATH, not by URL. A post moved into
// content/posts/archives/ keeps its published URL (/YYYY/MM/DD/slug/), so a
// URL-based filter could not tell it apart from a live post. Excluding the
// directory during the walk is the only correct boundary — see the ledger
// scope notes in issue #81. Do not "simplify" this into a URL filter.
func WalkSet(postsDir string) ([]string, error) {
	var files []string

	err := filepath.WalkDir(postsDir, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			base := d.Name()
			switch {
			case base == "archives":
				// The 2002–2024 corpus. Frozen; never pinged. Skip wholesale.
				return filepath.SkipDir
			case strings.HasPrefix(base, "_"), base == "node_modules", base == "tmp", base == "build":
				return filepath.SkipDir
			}
			return nil
		}

		ext := filepath.Ext(path)
		if ext != ".md" && ext != ".markdown" {
			return nil
		}
		if strings.Contains(path, ".sync-conflict-") {
			return nil
		}

		files = append(files, path)
		return nil
	})
	if err != nil {
		return nil, err
	}

	sort.Strings(files)
	return files, nil
}

// ExtractPairs walks the publishing corpus, renders each post's body, and
// collects every external link as a (canonical source URL, target URL) pair.
//
// Both bundle posts (<slug>/index.md) and single-file posts (YYYY-MM-DD.md)
// are handled by the shared parser. Drafts are skipped — their links are not
// live, so notifying them would fail verification; when a draft ships its
// pairs appear naturally with no extra bookkeeping.
func ExtractPairs(postsDir, baseURL string) (*ExtractResult, error) {
	files, err := WalkSet(postsDir)
	if err != nil {
		return nil, err
	}

	selfHost := hostOf(baseURL)

	seen := make(map[string]Pair)
	result := &ExtractResult{}

	for _, file := range files {
		posts, err := post.ParsePostFile(file, baseURL)
		if err != nil {
			// A single unparseable file should not abort the sweep; skip it.
			continue
		}
		for _, p := range posts {
			if p == nil {
				continue
			}
			if p.Draft {
				result.SkippedDrafts++
				continue
			}
			result.PostCount++

			source := canonicalSource(baseURL, p.Path)
			for _, target := range externalLinks(p.HTML, source, selfHost) {
				pair := Pair{Source: source, Target: target}
				seen[pair.Key()] = pair
			}
		}
	}

	result.Pairs = make([]Pair, 0, len(seen))
	for _, p := range seen {
		result.Pairs = append(result.Pairs, p)
	}
	sort.Slice(result.Pairs, func(i, j int) bool {
		if result.Pairs[i].Source != result.Pairs[j].Source {
			return result.Pairs[i].Source < result.Pairs[j].Source
		}
		return result.Pairs[i].Target < result.Pairs[j].Target
	})

	return result, nil
}

// canonicalSource builds the absolute, published URL for a post path.
// post.Path is "YYYY/MM/DD/slug" (no leading slash); the site serves it as a
// directory, so the canonical form carries a trailing slash.
func canonicalSource(baseURL, postPath string) string {
	return strings.TrimRight(baseURL, "/") + "/" + strings.Trim(postPath, "/") + "/"
}

// sourceDate reads the publication date out of a canonical source URL, whose
// path always starts /YYYY/MM/DD/ (see canonicalSource). The date comes from
// the URL rather than frontmatter so that a pair recorded months ago can be
// dated without re-parsing the post.
//
// The second result is false when the URL does not carry a date. Callers treat
// an unreadable date as old, because the expensive mistake is seeding a young
// post, never seeding a stale one.
func sourceDate(source string) (time.Time, bool) {
	u, err := url.Parse(source)
	if err != nil {
		return time.Time{}, false
	}
	parts := strings.Split(strings.Trim(u.Path, "/"), "/")
	if len(parts) < 3 {
		return time.Time{}, false
	}
	return dateFromParts(parts[0], parts[1], parts[2])
}

// dateFromParts parses three path segments as a UTC date.
func dateFromParts(year, month, day string) (time.Time, bool) {
	y, err := strconv.Atoi(year)
	if err != nil {
		return time.Time{}, false
	}
	m, err := strconv.Atoi(month)
	if err != nil {
		return time.Time{}, false
	}
	d, err := strconv.Atoi(day)
	if err != nil {
		return time.Time{}, false
	}
	if y < 1970 || m < 1 || m > 12 || d < 1 || d > 31 {
		return time.Time{}, false
	}
	return time.Date(y, time.Month(m), d, 0, 0, 0, 0, time.UTC), true
}

// externalLinks extracts every http(s) link from rendered post HTML that
// points off-host, resolved against the source URL and deduplicated.
func externalLinks(htmlBody, source, selfHost string) []string {
	base, err := url.Parse(source)
	if err != nil {
		return nil
	}

	doc, err := goquery.NewDocumentFromReader(strings.NewReader(htmlBody))
	if err != nil {
		return nil
	}

	found := make(map[string]struct{})
	doc.Find("a[href]").Each(func(_ int, s *goquery.Selection) {
		href, ok := s.Attr("href")
		if !ok {
			return
		}
		href = strings.TrimSpace(href)
		if href == "" {
			return
		}

		u, err := url.Parse(href)
		if err != nil {
			return
		}
		abs := base.ResolveReference(u)
		if abs.Scheme != "http" && abs.Scheme != "https" {
			return
		}
		if strings.EqualFold(abs.Hostname(), selfHost) {
			return
		}
		// Drop fragments; the target resource is the document, not a section.
		abs.Fragment = ""

		found[abs.String()] = struct{}{}
	})

	links := make([]string, 0, len(found))
	for l := range found {
		links = append(links, l)
	}
	sort.Strings(links)
	return links
}

// hostOf returns the hostname of a URL, or "" when it cannot be parsed.
func hostOf(raw string) string {
	u, err := url.Parse(raw)
	if err != nil {
		return ""
	}
	return u.Hostname()
}

// EnsurePostsDir verifies the posts directory exists so callers can fail
// early with a clear message rather than an empty sweep.
func EnsurePostsDir(postsDir string) error {
	info, err := os.Stat(postsDir)
	if err != nil {
		return fmt.Errorf("posts directory %q: %w", postsDir, err)
	}
	if !info.IsDir() {
		return fmt.Errorf("posts path %q is not a directory", postsDir)
	}
	return nil
}
