package jobs

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"sync"
	"testing"
	"time"
)

// fakeClient fails Start until fails runs out; it records the contexts
// that Start and Stop get.
type fakeClient struct {
	mu       sync.Mutex
	fails    int
	starts   []context.Context
	stops    []context.Context
	attempts chan struct{}
}

func (f *fakeClient) Start(ctx context.Context) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.starts = append(f.starts, ctx)
	f.attempts <- struct{}{}
	if f.fails > 0 {
		f.fails--
		return errors.New("dial tcp 127.0.0.1:1: connection refused")
	}
	return nil
}

func (f *fakeClient) Stop(ctx context.Context) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.stops = append(f.stops, ctx)
	return nil
}

// The runner tries again, waiting twice as long each time up to its
// longest wait, until River starts; the client runs on, whatever happens to
// the caller's context, until Stop stops it within the shutdown budget.
func TestStartTriesAgainUntilTheClientStarts(t *testing.T) {
	fake := &fakeClient{fails: 3, attempts: make(chan struct{}, 10)}
	var logs logBuffer
	r := newRunner(fake, Config{ShutdownTimeout: 7 * time.Second, Logger: newLogger(&logs)})
	r.firstRetry, r.lastRetry = 10*time.Millisecond, 25*time.Millisecond
	ctx, cancel := context.WithCancel(context.Background())

	start(t, r, ctx)
	for range 4 {
		receive(t, fake.attempts, 5*time.Second, "attempt to start")
	}
	logs.waitFor(t, `msg="jobs started" shutdown_timeout=7s`, 5*time.Second)
	cancel() // the server's context ends at shutdown, before the jobs stop

	fake.mu.Lock()
	running := fake.starts[3]
	fake.mu.Unlock()
	if running.Err() != nil {
		t.Errorf("the client's context ended with the caller's: %v", running.Err())
	}
	out := logs.String()
	for _, wait := range []string{"retry_in=10ms", "retry_in=20ms", "retry_in=25ms"} {
		if !strings.Contains(out, `msg="jobs did not start; trying again" error="dial tcp 127.0.0.1:1: connection refused" `+wait) {
			t.Errorf("logs lack the retry with %s:\n%s", wait, out)
		}
	}

	stopping := time.Now()
	if err := stop(t, r, context.Background(), time.Second); err != nil {
		t.Fatalf("Stop() = %v", err)
	}
	fake.mu.Lock()
	defer fake.mu.Unlock()
	if len(fake.stops) != 1 {
		t.Fatalf("Stop() called the client's Stop %d times, want once", len(fake.stops))
	}
	deadline, ok := fake.stops[0].Deadline()
	if budget := deadline.Sub(stopping); !ok || budget < 7*time.Second+cancelGrace || budget > 7*time.Second+cancelGrace+100*time.Millisecond {
		t.Errorf("the client's Stop got %s to stop (deadline set: %v), want 7s and cancelGrace", budget, ok)
	}
}

// River does not start in a database that the check refuses, and starts once it
// passes: each attempt asks it again.
func TestRiverStartsOnlyOnceTheCheckPasses(t *testing.T) {
	fake := &fakeClient{attempts: make(chan struct{}, 10)}
	var logs logBuffer
	asked := 0
	r := newRunner(fake, Config{ShutdownTimeout: time.Second, Logger: newLogger(&logs), Check: func(context.Context) error {
		if asked++; asked < 3 {
			return errors.New("the database is newer")
		}
		return nil
	}})
	r.firstRetry, r.lastRetry = 10*time.Millisecond, 10*time.Millisecond
	start(t, r, context.Background())
	logs.waitFor(t, `msg="jobs started"`, 5*time.Second)
	if err := stop(t, r, context.Background(), time.Second); err != nil {
		t.Fatalf("Stop() = %v", err)
	}
	refused := strings.Count(logs.String(), `msg="jobs did not start; trying again" error="the database is newer"`)
	if asked != 3 || refused != 2 || len(fake.starts) != 1 {
		t.Errorf("the check was asked %d times, refused %d, and River started %d times; want 3, 2 and 1", asked, refused, len(fake.starts))
	}
}

// leakWatcher records, as each attempt to start begins, how many of the
// earlier attempts' contexts are still live.
type leakWatcher struct {
	fakeClient
	liveEarlier chan int
}

func (l *leakWatcher) Start(ctx context.Context) error {
	l.mu.Lock()
	live := 0
	for _, earlier := range l.starts {
		if earlier.Err() == nil {
			live++
		}
	}
	l.mu.Unlock()
	l.liveEarlier <- live
	return l.fakeClient.Start(ctx)
}

// A failed attempt to start releases its context before the next attempt
// begins, so the retries leak none.
func TestAFailedAttemptReleasesItsContext(t *testing.T) {
	l := &leakWatcher{fakeClient: fakeClient{fails: 2, attempts: make(chan struct{}, 3)}, liveEarlier: make(chan int, 3)}
	var logs logBuffer
	r := newRunner(l, Config{ShutdownTimeout: time.Second, Logger: newLogger(&logs)})
	r.firstRetry, r.lastRetry = 10*time.Millisecond, 10*time.Millisecond
	start(t, r, context.Background())
	for attempt := range 3 {
		if live := receive(t, l.liveEarlier, 5*time.Second, "attempt to start"); live != 0 {
			t.Errorf("attempt %d began with %d earlier attempts' contexts live, want none", attempt+1, live)
		}
	}
	logs.waitFor(t, `msg="jobs started"`, 5*time.Second)

	if err := stop(t, r, context.Background(), time.Second); err != nil {
		t.Fatalf("Stop() = %v", err)
	}
}

// Stop ends the attempts to start without waiting out the pause between
// them, and has nothing to stop.
func TestStopEndsTheAttemptsToStart(t *testing.T) {
	fake := &fakeClient{fails: 1000, attempts: make(chan struct{}, 1000)}
	var logs logBuffer
	r := newRunner(fake, Config{ShutdownTimeout: time.Second, Logger: newLogger(&logs)})
	start(t, r, context.Background())
	receive(t, fake.attempts, 5*time.Second, "attempt to start")
	logs.waitFor(t, `msg="jobs did not start; trying again"`, 5*time.Second)
	if err := stop(t, r, context.Background(), firstRetry/2); err != nil {
		t.Errorf("Stop() = %v, want cancellation before the retry", err)
	}
	fake.mu.Lock()
	defer fake.mu.Unlock()
	if len(fake.stops) != 0 || len(fake.starts) != 1 {
		t.Errorf("client started %d times, stopped %d times; want one attempt and no stop", len(fake.starts), len(fake.stops))
	}
}

// slowStart is a client whose Start takes until release is closed.
type slowStart struct {
	fakeClient
	underWay, release chan struct{}
}

func (s *slowStart) Start(ctx context.Context) error {
	close(s.underWay)
	<-s.release
	return s.fakeClient.Start(ctx)
}

// Stop waits for an attempt to start that is under way, and stops the client
// that the attempt started.
func TestStopWaitsForAnAttemptUnderWay(t *testing.T) {
	slow := &slowStart{fakeClient: fakeClient{attempts: make(chan struct{}, 1)}, underWay: make(chan struct{}), release: make(chan struct{})}
	r := newRunner(slow, Config{ShutdownTimeout: time.Second, Logger: slog.New(slog.DiscardHandler)})
	start(t, r, context.Background())
	receive(t, slow.underWay, 5*time.Second, "attempt to start")

	stopped := make(chan error, 1)
	go func() { stopped <- r.Stop(context.Background()) }()
	select {
	case err := <-stopped:
		t.Fatalf("Stop() = %v while an attempt to start was under way", err)
	case <-time.After(100 * time.Millisecond):
	}
	close(slow.release)
	if err := receive(t, stopped, time.Second, "return from Stop"); err != nil {
		t.Errorf("Stop() = %v", err)
	}
	slow.mu.Lock()
	defer slow.mu.Unlock()
	if len(slow.stops) != 1 {
		t.Errorf("the client was stopped %d times, want once: the attempt under way started it", len(slow.stops))
	}
}

// hungStart is a client whose Start waits for its context, as River's does
// on a SELECT 1 that the database never answers.
type hungStart struct {
	fakeClient
	underWay chan struct{}
}

func (h *hungStart) Start(ctx context.Context) error {
	close(h.underWay)
	<-ctx.Done()
	return ctx.Err()
}

// Stop cancels an attempt to start that is under way, so that a database
// that never answers cannot hold the shutdown; nothing started, so there is
// no client to stop.
func TestStopCancelsAnAttemptUnderWay(t *testing.T) {
	hung := &hungStart{underWay: make(chan struct{})}
	r := newRunner(hung, Config{ShutdownTimeout: time.Second, Logger: slog.New(slog.DiscardHandler)})
	start(t, r, context.Background())
	receive(t, hung.underWay, 5*time.Second, "attempt to start")

	if err := stop(t, r, context.Background(), time.Second); err != nil {
		t.Errorf("Stop() = %v", err)
	}
	hung.mu.Lock()
	defer hung.mu.Unlock()
	if len(hung.stops) != 0 {
		t.Errorf("the client was stopped %d times, want none: it never started", len(hung.stops))
	}
}

// stopWatcher records whether the context the client started with stayed
// live while the runner stopped the client. It watches for a moment: a
// runner that still cancels that context on Stop does so from a goroutine
// of context.AfterFunc's, maybe just after the client's Stop began.
type stopWatcher struct {
	fakeClient
	liveAtStop chan bool
}

func (s *stopWatcher) Stop(ctx context.Context) error {
	s.mu.Lock()
	started := s.starts[len(s.starts)-1]
	s.mu.Unlock()
	select {
	case <-started.Done():
		s.liveAtStop <- false
	case <-time.After(100 * time.Millisecond):
		s.liveAtStop <- true
	}
	return s.fakeClient.Stop(ctx)
}

// Once the client has started, Stop stops it with the client's Stop alone:
// River then cancels its own contexts with its stop cause, on which its
// reindexer drops an interrupted index build, rather than with the plain
// cancellation of the context it started with, which skips that cleanup.
// That context is released once the client has stopped.
func TestStopLeavesTheStartedClientToItsOwnStop(t *testing.T) {
	w := &stopWatcher{fakeClient: fakeClient{attempts: make(chan struct{}, 1)}, liveAtStop: make(chan bool, 1)}
	var logs logBuffer
	r := newRunner(w, Config{ShutdownTimeout: time.Second, Logger: newLogger(&logs)})
	start(t, r, context.Background())
	receive(t, w.attempts, 5*time.Second, "attempt to start")
	// The client's Start may still be returning. A Stop now could land in
	// the documented window before the runner stops watching for Stop, and
	// cancel that context; the runner logs the start only after that window.
	logs.waitFor(t, `msg="jobs started"`, 5*time.Second)

	if err := stop(t, r, context.Background(), time.Second); err != nil {
		t.Fatalf("Stop() = %v", err)
	}
	if !receive(t, w.liveAtStop, time.Second, "stop of the client") {
		t.Error("Stop cancelled the context the client started with instead of leaving the client to its own Stop")
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.starts[0].Err() == nil {
		t.Error("the context the client started with is still live after Stop: it is never released")
	}
}
