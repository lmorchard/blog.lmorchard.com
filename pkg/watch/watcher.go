package watch

import (
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/fsnotify/fsnotify"
)

// Problem is a directory the watcher failed to register, or a root it could
// not walk. Registration failures used to be discarded, which made a partial
// watch set indistinguishable from a complete one.
type Problem struct {
	Path string
	Err  error
}

func (p Problem) String() string {
	return fmt.Sprintf("%s: %v", p.Path, p.Err)
}

type Watcher struct {
	fswatcher *fsnotify.Watcher
	debounce  time.Duration
	onChange  func(changedFiles []string)
	roots     []string

	mu         sync.Mutex
	timer      *time.Timer
	pending    map[string]bool
	stopCh     chan struct{}
	closed     bool
	dead       bool
	deadReason string
	problems   []Problem
	watched    int
	onProblem  func(Problem)
	onStop     func(reason string)
}

// NewWatcher creates a recursive directory watcher with debounced change notifications.
//
// Registration failures are collected rather than discarded: read them with
// Problems after construction, and set OnProblem to hear about failures that
// happen later (a directory created mid-session). If no directory in any root
// can be registered the constructor fails, so a watcher that cannot watch is
// never mistaken for a working one.
func NewWatcher(roots []string, debounce time.Duration, onChange func(changedFiles []string)) (*Watcher, error) {
	if debounce <= 0 {
		debounce = 2 * time.Second
	}

	fsw, err := fsnotify.NewWatcher()
	if err != nil {
		return nil, fmt.Errorf("failed to create fsnotify watcher: %w", err)
	}

	w := &Watcher{
		fswatcher: fsw,
		debounce:  debounce,
		onChange:  onChange,
		roots:     roots,
		pending:   make(map[string]bool),
		stopCh:    make(chan struct{}),
	}

	added := 0
	var problems []Problem
	for _, root := range roots {
		n, probs := w.addRecursive(root)
		added += n
		problems = append(problems, probs...)
	}
	w.watched = added
	w.problems = problems

	if added == 0 {
		_ = fsw.Close()
		if len(problems) > 0 {
			return nil, fmt.Errorf("no directories could be watched (first problem: %s)", problems[0])
		}
		return nil, fmt.Errorf("no directories could be watched (no roots given)")
	}

	return w, nil
}

// SetOnProblem registers a callback for registration failures discovered after
// construction, such as a directory created mid-session.
func (w *Watcher) SetOnProblem(fn func(Problem)) {
	w.mu.Lock()
	w.onProblem = fn
	w.mu.Unlock()
}

// SetOnStop registers a callback for the watch loop ending without Close being
// called. It runs once, with a short reason naming the channel that closed.
func (w *Watcher) SetOnStop(fn func(reason string)) {
	w.mu.Lock()
	w.onStop = fn
	w.mu.Unlock()
}

// Problems returns the registration failures collected so far.
func (w *Watcher) Problems() []Problem {
	w.mu.Lock()
	defer w.mu.Unlock()
	out := make([]Problem, len(w.problems))
	copy(out, w.problems)
	return out
}

// WatchCount reports how many directories are registered.
func (w *Watcher) WatchCount() int {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.watched
}

// Dead reports whether the watch loop exited without Close being called.
func (w *Watcher) Dead() bool {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.dead
}

// DeadReason names why the watch loop stopped, or "" while it is running.
func (w *Watcher) DeadReason() string {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.deadReason
}

// addRecursive registers every directory under root and returns how many it
// registered plus the paths it could not.
func (w *Watcher) addRecursive(root string) (int, []Problem) {
	added := 0
	var problems []Problem

	walkErr := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			problems = append(problems, Problem{Path: path, Err: err})
			// A subtree we cannot read is reportable, not fatal to the walk.
			return nil
		}
		if !d.IsDir() {
			return nil
		}
		base := d.Name()
		if path != root && (strings.HasPrefix(base, ".") || base == "node_modules" || base == "build" || base == "tmp") {
			return filepath.SkipDir
		}
		if addErr := w.fswatcher.Add(path); addErr != nil {
			problems = append(problems, Problem{Path: path, Err: addErr})
			return nil
		}
		added++
		return nil
	})
	if walkErr != nil {
		problems = append(problems, Problem{Path: root, Err: walkErr})
	}

	return added, problems
}

// AddDir registers a directory tree discovered after construction and reports
// anything it could not register.
func (w *Watcher) AddDir(path string) {
	added, problems := w.addRecursive(path)
	if added > 0 {
		w.mu.Lock()
		w.watched += added
		w.mu.Unlock()
	}
	w.recordProblems(problems)
}

func (w *Watcher) recordProblems(problems []Problem) {
	if len(problems) == 0 {
		return
	}
	w.mu.Lock()
	w.problems = append(w.problems, problems...)
	fn := w.onProblem
	w.mu.Unlock()
	if fn != nil {
		for _, p := range problems {
			fn(p)
		}
	}
}

// Start listens for filesystem events and triggers the debounced callback.
//
// Chmod events are skipped on purpose: a save that changes only permissions,
// or an atomic rename-save that restores the old mtime, produces no rebuild by
// design. That is not a dead watcher; a dead watcher is reported through
// OnStop and Dead.
func (w *Watcher) Start() {
	go func() {
		for {
			select {
			case <-w.stopCh:
				return

			case event, ok := <-w.fswatcher.Events:
				if !ok {
					w.reportStopped("file event channel closed")
					return
				}

				// Skip chmod or non-modifying events
				if event.Has(fsnotify.Chmod) {
					continue
				}

				// If a new directory is created, watch it recursively
				if event.Has(fsnotify.Create) {
					if info, err := os.Stat(event.Name); err == nil && info.IsDir() {
						w.AddDir(event.Name)
					}
				}

				w.recordChange(event.Name)

			case err, ok := <-w.fswatcher.Errors:
				if !ok {
					w.reportStopped("watch error channel closed")
					return
				}
				fmt.Fprintf(os.Stderr, "Watch error: %v\n", err)
			}
		}
	}()
}

// reportStopped records and announces an unexpected end of the watch loop. It
// does nothing once Close has been called, because a closed Events channel is
// then expected.
func (w *Watcher) reportStopped(reason string) {
	w.mu.Lock()
	if w.closed {
		w.mu.Unlock()
		return
	}
	w.dead = true
	w.deadReason = reason
	fn := w.onStop
	w.mu.Unlock()

	if fn != nil {
		fn(reason)
	}
}

func (w *Watcher) recordChange(file string) {
	w.mu.Lock()
	defer w.mu.Unlock()

	w.pending[file] = true

	if w.timer != nil {
		w.timer.Stop()
	}

	w.timer = time.AfterFunc(w.debounce, func() {
		w.mu.Lock()
		var changed []string
		for f := range w.pending {
			changed = append(changed, f)
		}
		w.pending = make(map[string]bool)
		w.mu.Unlock()

		if len(changed) > 0 && w.onChange != nil {
			w.onChange(changed)
		}
	})
}

// Close stops the watcher.
func (w *Watcher) Close() error {
	w.mu.Lock()
	if !w.closed {
		w.closed = true
		close(w.stopCh)
	}
	if w.timer != nil {
		w.timer.Stop()
	}
	w.mu.Unlock()
	return w.fswatcher.Close()
}

// ResolveRoots returns the directories to watch. Explicit paths win when any
// survive trimming; otherwise defaults are used unchanged. Order is preserved
// and duplicates are dropped, so a repeated -watch-path costs nothing.
func ResolveRoots(explicit, defaults []string) []string {
	picked := cleanPaths(explicit)
	if len(picked) == 0 {
		return cleanPaths(defaults)
	}
	return picked
}

func cleanPaths(paths []string) []string {
	seen := make(map[string]bool, len(paths))
	out := make([]string, 0, len(paths))
	for _, p := range paths {
		p = strings.TrimSpace(p)
		if p == "" || seen[p] {
			continue
		}
		seen[p] = true
		out = append(out, p)
	}
	return out
}
