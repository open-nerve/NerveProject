package app

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"log/slog"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
)

// The tests are inside the package: what the writer counts and holds is read
// from it, as nothing in production reads a count after Stop (re-110 m4 ①).

var (
	alice = uuid.MustParse("0199a2b4-0000-7000-8000-000000000001")
	token = uuid.MustParse("0199a2b4-0000-7000-8000-000000000002")
	bob   = uuid.MustParse("0199a2b4-0000-7000-8000-000000000003")
)

// call is the n-th call a test adds, told apart by its id.
func call(n int) domain.Call {
	var id uuid.UUID
	binary.BigEndian.PutUint64(id[8:], uint64(n))
	return domain.Call{ID: id, ActorID: alice, Kind: domain.Session, Method: "PATCH", Route: "/api/v0/me", Path: "/api/v0/me", Status: 200}
}

// failing is call(n) as refuse refuses it.
func failing(n int) domain.Call {
	c := call(n)
	c.Path = "/refused"
	return c
}

var errRefused = errors.New("refused")

// refuse is a store's answer that fails every attempt at a batch holding a
// failing call.
func refuse(_ context.Context, batch []domain.Call) error {
	if slices.ContainsFunc(batch, func(c domain.Call) bool { return c.Path == "/refused" }) {
		return errRefused
	}
	return nil
}

// store is the writer's CallStore, a fake: it keeps each attempt's calls and
// the calls written. An attempt first runs answer, when one is set (before
// the writer starts), out of the store's lock: it may wait on ctx, add a
// call, move the runtime clock, or fail the attempt.
type store struct {
	answer func(ctx context.Context, batch []domain.Call) error
	mu     sync.Mutex
	tries  [][]domain.Call
	rows   []domain.Call
}

func (s *store) InsertCalls(ctx context.Context, batch []domain.Call) error {
	s.mu.Lock()
	s.tries = append(s.tries, slices.Clone(batch))
	s.mu.Unlock()
	if s.answer != nil {
		if err := s.answer(ctx, batch); err != nil {
			return err
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.rows = append(s.rows, batch...)
	return nil
}

// written are the calls written, in order.
func (s *store) written() []domain.Call {
	s.mu.Lock()
	defer s.mu.Unlock()
	return slices.Clone(s.rows)
}

// count is how many calls were written.
func (s *store) count() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return len(s.rows)
}

// attempts are the sizes of the attempts, in order.
func (s *store) attempts() []int {
	s.mu.Lock()
	defer s.mu.Unlock()
	sizes := []int{}
	for _, batch := range s.tries {
		sizes = append(sizes, len(batch))
	}
	return sizes
}

// tried is how many attempts held c.
func (s *store) tried(c domain.Call) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	n := 0
	for _, batch := range s.tries {
		if slices.Contains(batch, c) {
			n++
		}
	}
	return n
}

// runtimeClock is the writer's runtime clock, a fake: it starts at the real
// now (the brief's date rule) and moves only when a test or an answer moves
// it.
type runtimeClock struct {
	mu sync.Mutex
	at time.Time
}

func (c *runtimeClock) now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.at
}

func (c *runtimeClock) move(d time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.at = c.at.Add(d)
}

// logs is what a writer logged, a JSON line each.
type logs struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (l *logs) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.buf.Write(p)
}

// entry is a line logged: its level and message, and a WARN's two counts.
type entry struct {
	Level       string `json:"level"`
	Msg         string `json:"msg"`
	BufferFull  int    `json:"buffer_full"`
	WriteFailed int    `json:"write_failed"`
}

// world is a writer over a fake store and a fake runtime clock, and what it
// logged. A writer started and not stopped by its test is stopped as the
// test ends.
type world struct {
	t                *testing.T
	store            *store
	runtime          *runtimeClock
	logged           *logs
	w                *Writer
	started, stopped bool
}

func newWorld(t *testing.T) *world {
	x := &world{t: t, store: &store{}, runtime: &runtimeClock{at: time.Now()}, logged: &logs{}}
	x.w = NewWriter(x.store, slog.New(slog.NewJSONHandler(x.logged, nil)), x.runtime.now)
	t.Cleanup(func() {
		if !x.started || x.stopped {
			return
		}
		ctx, cancel := context.WithTimeout(context.Background(), time.Second)
		defer cancel()
		select {
		case <-x.stopping(ctx):
		case <-time.After(5 * time.Second):
			t.Errorf("the writer has not stopped within 5s of the test's end")
		}
	})
	return x
}

func (x *world) start(every time.Duration) {
	x.started = true
	x.w.Start(every)
}

// stopping runs Stop(ctx) in the background; the channel closes once it has
// returned.
func (x *world) stopping(ctx context.Context) <-chan struct{} {
	x.stopped = true
	done := make(chan struct{})
	go func() {
		x.w.Stop(ctx)
		close(done)
	}()
	return done
}

// stop runs Stop(ctx), failing the test when it has not returned within d.
func (x *world) stop(ctx context.Context, d time.Duration) {
	x.t.Helper()
	select {
	case <-x.stopping(ctx):
	case <-time.After(d):
		x.t.Fatalf("Stop has not returned within %s", d)
	}
}

// lines are the lines logged so far.
func (x *world) lines() []entry {
	x.t.Helper()
	x.logged.mu.Lock()
	defer x.logged.mu.Unlock()
	var out []entry
	for line := range strings.Lines(x.logged.buf.String()) {
		var e entry
		if err := json.Unmarshal([]byte(line), &e); err != nil {
			x.t.Fatalf("log line %q: %v", line, err)
		}
		out = append(out, e)
	}
	return out
}

// warnings are the WARNs of calls dropped logged so far.
func (x *world) warnings() []entry {
	x.t.Helper()
	var out []entry
	for _, e := range x.lines() {
		if e.Level == "WARN" && e.Msg == "api call log dropped" {
			out = append(out, e)
		}
	}
	return out
}

// pending are the two counts no WARN has logged yet and the calls in the
// buffer.
func (x *world) pending() (bufferFull, writeFailed, buffered int) {
	x.w.mu.Lock()
	defer x.w.mu.Unlock()
	return x.w.bufferFull, x.w.writeFailed, len(x.w.calls)
}

// await returns once ready holds, failing the test with what when it has not
// within 5 s: a bounded poll, never a sleep that stands for the wait.
func await(t *testing.T, what string, ready func() bool) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for !ready() {
		if time.Now().After(deadline) {
			t.Fatalf("not within 5s: %s", what)
		}
		time.Sleep(time.Millisecond)
	}
}
