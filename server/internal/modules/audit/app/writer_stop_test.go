package app

import (
	"context"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
)

// A second Stop waits for the first to have finished, or for its own
// context, and returns (M8 P3a limited review, minor 1; M8 P3b spec §2.2):
// started or not, the writer stopped once is not stopped again, writing
// nothing and logging no second api call log stopped. The second Stop has
// a context with no deadline: the right writer returns at once, so the 2 s
// is a guard that waits for its return, not for time to pass; one that
// sends to the ended goroutine waits for ever.
func TestASecondStopWaitsForTheFirst(t *testing.T) {
	for _, tt := range []struct {
		name    string
		started bool
	}{{"started", true}, {"never started", false}} {
		t.Run(tt.name, func(t *testing.T) {
			x := newWorld(t)
			if tt.started {
				x.start(time.Hour)
			}
			x.add(0, 3)
			x.stop(context.Background(), 5*time.Second)
			x.stop(context.Background(), 2*time.Second)
			if got := x.store.written(); !slices.Equal(got, calls(0, 3)) || !slices.Equal(x.lines(), []entry{stopped}) {
				t.Errorf("written %d calls, logged %v; want the 3, only %v", len(got), x.lines(), stopped)
			}
		})
	}
}

// A second Stop whose own context is done returns at once while the first
// is still writing (M8 P3b spec §2.2, R11; M8 P3b whole-branch review,
// observation 6): it waits for the first to have finished or for its own
// context, whichever comes first, never for the first alone. The store holds
// the first Stop's write, whatever that write's context, until the test lets
// it go, so the first cannot finish meanwhile; the 2 s are guards that wait
// for a return, not for time to pass. Let go, the first writes the calls and
// logs api call log stopped once: the second wrote nothing and logged
// nothing.
func TestASecondStopReturnsOnceItsContextIsDone(t *testing.T) {
	for _, tt := range []struct {
		name    string
		started bool
	}{{"started", true}, {"never started", false}} {
		t.Run(tt.name, func(t *testing.T) {
			x := newWorld(t)
			writing, held := make(chan struct{}), make(chan struct{})
			var began, released sync.Once
			x.store.answer = func(context.Context, []domain.Call) error {
				began.Do(func() { close(writing) })
				<-held
				return nil
			}
			letGo := func() { released.Do(func() { close(held) }) }
			t.Cleanup(letGo) // a cell that fails lets the first Stop end too
			if tt.started {
				x.start(time.Hour)
			}
			x.add(0, 3)
			first := x.stopping(context.Background())
			select {
			case <-writing:
			case <-time.After(2 * time.Second):
				t.Fatal("the first Stop has not begun its write within 2s")
			}
			done, cancel := context.WithCancel(context.Background())
			cancel()
			x.stop(done, 2*time.Second)
			letGo()
			select {
			case <-first:
			case <-time.After(2 * time.Second):
				t.Fatal("the first Stop has not returned within 2s of its write let go")
			}
			if got := x.store.written(); !slices.Equal(got, calls(0, 3)) || !slices.Equal(x.lines(), []entry{stopped}) {
				t.Errorf("written %d calls, logged %v; want the 3, only %v", len(got), x.lines(), stopped)
			}
		})
	}
}

// Start after Stop starts nothing (M8 P3a limited review, minor 1; M8 P3b
// spec §2.2, R11): no writing goroutine that nobody would stop, so a call
// added after counts as the buffer full, and no WARN would tell it. What is
// read is the flag, under the writer's lock: that no goroutine runs would
// take a wait for nothing to happen.
func TestStartAfterStopStartsNothing(t *testing.T) {
	x := newWorld(t)
	x.stop(context.Background(), 2*time.Second)
	x.start(time.Hour)
	x.w.mu.Lock()
	started := x.w.started
	x.w.mu.Unlock()
	x.w.Add(call(0))
	if full, failed, buffered := x.pending(); started || full != 1 || failed != 0 || buffered != 0 {
		t.Errorf("Start after Stop: started %t; a call after: %d full, %d failed, %d buffered; want not started, 1, 0 and 0", started, full, failed,
			buffered)
	}
}
