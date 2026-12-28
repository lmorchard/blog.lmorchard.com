package webmention

import (
	"context"
	"fmt"
	"time"
)

// Options configures a webmentions run.
type Options struct {
	PostsDir   string
	BaseURL    string
	LedgerPath string

	// DryRun reports what would happen without sending or writing.
	DryRun bool

	// Concurrency bounds parallel discovery/sends. Kept small and polite:
	// this is one person's blog, not a crawler. Zero means default.
	Concurrency int

	// Logf receives progress lines. Nil means discard.
	Logf func(format string, args ...any)

	// SeedCutoff is the oldest post date seed may claim as historic. Posts
	// published on or after it are left unrecorded, so the next send notifies
	// them. Zero disables the cutoff and seeds the whole walk set, which is the
	// pre-#86 behaviour and only correct when no sender is enabled yet.
	//
	// The seed exists to protect the old catalogue from a first-run flood. A
	// post published the same week as the seed is not old catalogue: its links
	// are new to the world, and a terminal seed row would suppress them forever.
	SeedCutoff time.Time
}

func (o Options) logf(format string, args ...any) {
	if o.Logf != nil {
		o.Logf(format, args...)
	}
}

// SeedResult summarizes a seed run.
type SeedResult struct {
	Posts int
	Pairs int
	Added int
	// Recent counts pairs deliberately left unrecorded because their post was
	// published on or after SeedCutoff.
	Recent  int
	Changed bool
}

// Seed records every current walk-set pair as StatusSeed WITHOUT sending.
//
// This is a hard prerequisite to enabling the sender: without it, the first
// send walks the entire live corpus and notifies every site ever linked — a
// flood, and a spam-adjacent one. Run seed once, review the diff, commit.
func Seed(opts Options) (*SeedResult, error) {
	if err := EnsurePostsDir(opts.PostsDir); err != nil {
		return nil, err
	}

	extracted, err := ExtractPairs(opts.PostsDir, opts.BaseURL)
	if err != nil {
		return nil, err
	}

	ledger, err := NewLedger(opts.LedgerPath)
	if err != nil {
		return nil, err
	}

	res := &SeedResult{Posts: extracted.PostCount, Pairs: len(extracted.Pairs)}
	for _, p := range extracted.Pairs {
		if isRecent(p, opts.SeedCutoff) {
			res.Recent++
			continue
		}
		if ledger.Append(Entry{Source: p.Source, Target: p.Target, Status: StatusSeed}) {
			res.Added++
		}
	}

	if res.Added > 0 && !opts.DryRun {
		if err := ledger.Save(); err != nil {
			return nil, err
		}
		res.Changed = true
	}

	opts.logf("seed: %d posts, %d pairs, %d newly recorded, %d left for send as recent (drafts skipped: %d)",
		extracted.PostCount, len(extracted.Pairs), res.Added, res.Recent, extracted.SkippedDrafts)
	return res, nil
}

// isRecent reports whether a pair belongs to a post published on or after the
// cutoff. A zero cutoff, or a source URL without a readable date, is treated as
// old: seeding a stale post costs nothing, while seeding a young one loses its
// notification permanently.
func isRecent(p Pair, cutoff time.Time) bool {
	if cutoff.IsZero() {
		return false
	}
	when, ok := sourceDate(p.Source)
	if !ok {
		return false
	}
	return !when.Before(cutoff)
}

// UnseedResult summarizes an unseed run.
type UnseedResult struct {
	Since   string
	Removed int
	Changed bool
}

// Unseed drops seed rows for posts published on or after since, so the next
// send notifies those pairs. It is the repair for a ledger seeded before
// SeedCutoff existed: those rows are terminal by design, so correcting them
// means removing them, not re-labelling them.
//
// Only StatusSeed rows are touched. An ok row means the target was really
// notified, and a noendpoint row is a deliberate verdict — re-sending either
// would be a real duplicate webmention.
func Unseed(opts Options, since time.Time) (*UnseedResult, error) {
	ledger, err := NewLedger(opts.LedgerPath)
	if err != nil {
		return nil, err
	}

	res := &UnseedResult{Since: since.UTC().Format("2006-01-02")}
	res.Removed = ledger.RemoveWhere(func(e Entry) bool {
		if e.Status != StatusSeed {
			return false
		}
		when, ok := sourceDate(e.Source)
		if !ok {
			return false
		}
		return !when.Before(since)
	})

	if res.Removed > 0 && !opts.DryRun {
		if err := ledger.Save(); err != nil {
			return nil, err
		}
		res.Changed = true
	}

	opts.logf("unseed: since %s, %d seed row(s) released for send", res.Since, res.Removed)
	return res, nil
}

// SendResultSet summarizes a send run.
type SendResultSet struct {
	Posts        int
	Pairs        int
	AlreadyKnown int
	Sent         int
	NoEndpoint   int
	Failed       int
	Changed      bool
}

// sendFn is the notification function SendRun uses. It is a package variable
// so tests can substitute a deterministic stub instead of reaching the network.
var sendFn = Send

// SendRun notifies every walk-set pair absent from the ledger, then records an
// OK row for each success and a noendpoint row for each target that advertises
// no endpoint.
//
// A pair we tried and failed to notify (a fetch error, a non-2xx discovery
// response) is simply not recorded, so the next run retries it naturally. A
// target that genuinely advertises no endpoint IS recorded (status noendpoint)
// so later runs skip re-polling it. When nothing is new, this is a no-op and
// writes nothing — which is also why a re-run cannot loop.
func SendRun(ctx context.Context, opts Options) (*SendResultSet, error) {
	if err := EnsurePostsDir(opts.PostsDir); err != nil {
		return nil, err
	}

	extracted, err := ExtractPairs(opts.PostsDir, opts.BaseURL)
	if err != nil {
		return nil, err
	}

	ledger, err := NewLedger(opts.LedgerPath)
	if err != nil {
		return nil, err
	}

	res := &SendResultSet{Posts: extracted.PostCount, Pairs: len(extracted.Pairs)}

	var newPairs []Pair
	for _, p := range extracted.Pairs {
		if ledger.Has(p.Source, p.Target) {
			res.AlreadyKnown++
			continue
		}
		newPairs = append(newPairs, p)
	}

	if len(newPairs) == 0 {
		opts.logf("send: nothing new (%d pairs, all known)", len(extracted.Pairs))
		return res, nil
	}

	opts.logf("send: %d new pair(s) to notify", len(newPairs))

	added := 0
	for _, p := range newPairs {
		if opts.DryRun {
			opts.logf("  would notify %s -> %s", p.Source, p.Target)
			continue
		}

		outcome := sendFn(ctx, p.Source, p.Target)
		switch {
		case outcome.NoEndpoint:
			// Terminal: the target advertises no endpoint. Record it so the
			// next run skips this pair instead of re-polling a site that does
			// not support webmentions. Only ever reached for a 2xx response
			// with no rel (see DiscoverEndpoint) — a failed fetch is an error
			// and stays retryable.
			res.NoEndpoint++
			added++
			ledger.Append(Entry{
				Source:    p.Source,
				Target:    p.Target,
				Status:    StatusNoEndpoint,
				CheckedAt: time.Now().UTC().Format(time.RFC3339),
			})
			opts.logf("  skip %s (no endpoint, recorded)", p.Target)
		case outcome.Err != nil:
			res.Failed++
			opts.logf("  FAIL %s -> %s: %v", p.Source, p.Target, outcome.Err)
		default:
			res.Sent++
			added++
			ledger.Append(Entry{
				Source: p.Source,
				Target: p.Target,
				Status: StatusOK,
				SentAt: time.Now().UTC().Format(time.RFC3339),
			})
			opts.logf("  sent %s -> %s (%d)", p.Source, p.Target, outcome.Status)
		}
	}

	if added > 0 && !opts.DryRun {
		if err := ledger.Save(); err != nil {
			return nil, err
		}
		res.Changed = true
	}

	opts.logf("send: %d sent, %d no-endpoint, %d failed, %d already known",
		res.Sent, res.NoEndpoint, res.Failed, res.AlreadyKnown)
	return res, nil
}

// PruneResult summarizes a prune run.
type PruneResult struct {
	Posts   int
	Removed int
	Changed bool
}

// Prune drops ledger rows whose source is not in the current walk set.
// Lossless by construction (see Ledger.Prune), but run manually alongside an
// archive move — never automatically.
func Prune(opts Options) (*PruneResult, error) {
	if err := EnsurePostsDir(opts.PostsDir); err != nil {
		return nil, err
	}

	extracted, err := ExtractPairs(opts.PostsDir, opts.BaseURL)
	if err != nil {
		return nil, err
	}
	sources := make(map[string]struct{}, extracted.PostCount)
	for _, p := range extracted.Pairs {
		sources[p.Source] = struct{}{}
	}

	ledger, err := NewLedger(opts.LedgerPath)
	if err != nil {
		return nil, err
	}

	res := &PruneResult{Posts: extracted.PostCount}
	res.Removed = ledger.Prune(sources)

	if res.Removed > 0 && !opts.DryRun {
		if err := ledger.Save(); err != nil {
			return nil, err
		}
		res.Changed = true
	}

	opts.logf("prune: %d rows removed (%d posts in walk set)", res.Removed, extracted.PostCount)
	return res, nil
}

// PairCount is a small helper for reporting.
func PairCount(pairs []Pair) string {
	return fmt.Sprintf("%d pair(s)", len(pairs))
}
