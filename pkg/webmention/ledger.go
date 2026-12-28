package webmention

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// Ledger statuses.
const (
	// StatusOK marks a pair we actually notified.
	StatusOK = "ok"
	// StatusSeed marks a pair that existed at seed time and was deliberately
	// NOT sent — the historic boundary. Distinct from OK so we can tell
	// "suppressed at boundary" from "genuinely notified", and backfill a
	// specific old post later by flipping its rows.
	StatusSeed = "seed"
	// StatusNoEndpoint marks a pair whose target advertises no webmention
	// endpoint (a 2xx page with no rel="webmention" and no Link header).
	// Unlike a failed send, this is a TERMINAL verdict: the pair is skipped
	// on later runs so we do not re-poll sites that never asked for us. It is
	// kept distinct from OK so it stays legible, and carries CheckedAt so a
	// future --recheck can revisit it if a site adds support.
	StatusNoEndpoint = "noendpoint"
)

// Entry is one line of the ledger: the durable record that a pair has been
// dealt with. A failed send is simply not recorded, so the next run retries
// it naturally — there is no error state.
type Entry struct {
	Source string `json:"source"`
	Target string `json:"target"`
	Status string `json:"status"`
	SentAt string `json:"sent_at,omitempty"`
	// CheckedAt is set for StatusNoEndpoint: when the target was found to
	// advertise no endpoint. Lets a future recheck decide whether the verdict
	// is stale.
	CheckedAt string `json:"checked_at,omitempty"`
}

// Key returns the pair identity of an entry.
func (e Entry) Key() string {
	return e.Source + " " + e.Target
}

// Ledger is an append-only record of handled pairs, persisted as JSONL.
//
// JSONL rather than a single JSON object or SQLite: one line per pair gives
// single-line diffs, greppable history, and merge-friendly appends in a file
// committed to the repo (issue #81).
type Ledger struct {
	path    string
	entries map[string]Entry
	order   []string
}

// NewLedger loads a ledger from path. A missing file is an empty ledger, not
// an error — the first run has nothing recorded yet.
func NewLedger(path string) (*Ledger, error) {
	l := &Ledger{
		path:    path,
		entries: make(map[string]Entry),
	}

	f, err := os.Open(path)
	if os.IsNotExist(err) {
		return l, nil
	}
	if err != nil {
		return nil, fmt.Errorf("open ledger %q: %w", path, err)
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	scanner.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	lineNo := 0
	for scanner.Scan() {
		lineNo++
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		var e Entry
		if err := json.Unmarshal([]byte(line), &e); err != nil {
			return nil, fmt.Errorf("ledger %q line %d: %w", path, lineNo, err)
		}
		if _, exists := l.entries[e.Key()]; !exists {
			l.order = append(l.order, e.Key())
		}
		l.entries[e.Key()] = e
	}
	if err := scanner.Err(); err != nil {
		return nil, fmt.Errorf("read ledger %q: %w", path, err)
	}

	return l, nil
}

// Has reports whether a pair is already recorded (any status).
func (l *Ledger) Has(source, target string) bool {
	_, ok := l.entries[source+" "+target]
	return ok
}

// Entries returns all entries in insertion order.
func (l *Ledger) Entries() []Entry {
	out := make([]Entry, 0, len(l.order))
	for _, k := range l.order {
		out = append(out, l.entries[k])
	}
	return out
}

// Len returns the number of recorded pairs.
func (l *Ledger) Len() int { return len(l.entries) }

// Append records an entry. The returned bool reports whether it was newly
// added (false when the pair was already present, in which case nothing is
// changed) so callers can count only genuine additions.
func (l *Ledger) Append(e Entry) bool {
	key := e.Key()
	if _, exists := l.entries[key]; exists {
		return false
	}
	l.entries[key] = e
	l.order = append(l.order, key)
	return true
}

// Prune removes entries whose source is not in the given walk set. This is
// lossless: a ledger row only matters while its source post is walkable, so
// rows for archived posts can never be queried again. Returns the number
// removed.
//
// Prune is intentionally manual — wired to the archive-move runbook, never
// run automatically. A rename or a delete-then-restore would otherwise
// silently drop rows and cause a re-send on return.
func (l *Ledger) Prune(sources map[string]struct{}) int {
	removed := 0
	kept := make([]string, 0, len(l.order))
	for _, k := range l.order {
		e := l.entries[k]
		if _, ok := sources[e.Source]; !ok {
			delete(l.entries, k)
			removed++
			continue
		}
		kept = append(kept, k)
	}
	l.order = kept
	return removed
}

// RemoveWhere deletes every entry for which drop reports true and returns the
// number removed. The predicate keeps the ledger free of policy: callers decide
// what a removable row is.
func (l *Ledger) RemoveWhere(drop func(Entry) bool) int {
	removed := 0
	kept := make([]string, 0, len(l.order))
	for _, k := range l.order {
		e := l.entries[k]
		if drop(e) {
			delete(l.entries, k)
			removed++
			continue
		}
		kept = append(kept, k)
	}
	l.order = kept
	return removed
}

// Save writes the ledger back to disk as JSONL, sorted for stable diffs.
func (l *Ledger) Save() error {
	if err := os.MkdirAll(filepath.Dir(l.path), 0755); err != nil {
		return fmt.Errorf("create ledger dir: %w", err)
	}

	entries := l.Entries()
	sort.Slice(entries, func(i, j int) bool {
		if entries[i].Source != entries[j].Source {
			return entries[i].Source < entries[j].Source
		}
		return entries[i].Target < entries[j].Target
	})

	var sb strings.Builder
	for _, e := range entries {
		b, err := json.Marshal(e)
		if err != nil {
			return fmt.Errorf("marshal ledger entry: %w", err)
		}
		sb.Write(b)
		sb.WriteByte('\n')
	}

	if err := os.WriteFile(l.path, []byte(sb.String()), 0644); err != nil {
		return fmt.Errorf("write ledger %q: %w", l.path, err)
	}
	return nil
}
