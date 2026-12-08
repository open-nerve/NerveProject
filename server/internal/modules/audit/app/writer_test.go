package app

import (
	"context"
	"slices"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
)

// calls are call(from) to call(to-1).
func calls(from, to int) []domain.Call {
	var out []domain.Call
	for n := from; n < to; n++ {
		out = append(out, call(n))
	}
	return out
}

// add adds call(from) to call(to-1).
func (x *world) add(from, to int) {
	for _, c := range calls(from, to) {
		x.w.Add(c)
	}
}

// settle adds c, which the store refuses, then m, and returns once m is
// written: the tick that dropped c has ended, WARN or none, as m came after
// it to a tick of its own.
func (x *world) settle(c, m domain.Call) {
	x.t.Helper()
	x.w.Add(c)
	await(x.t, "the call refused twice", func() bool { return x.store.tried(c) == 2 })
	x.w.Add(m)
	await(x.t, "the call after it written", func() bool { return slices.Contains(x.store.written(), m) })
}

var (
	stopped = entry{Level: "INFO", Msg: "api call log stopped"}
	// dropped is the WARN of full calls dropped as the buffer was full and
	// failed as their batch failed.
	dropped = func(full, failed int) entry {
		return entry{Level: "WARN", Msg: "api call log dropped", BufferFull: full, WriteFailed: failed}
	}
)

// The buffer holds at most 10 000 calls (M8 design 3.8, M8 P3a spec §2.5): a
// call added beyond is dropped and counted as the buffer full, never kept.
// The tick takes the buffer whole, its array too, so that a peak's memory
// goes with it, and the first WARN tells the drops at once.
func TestTheBufferHoldsTenThousandCalls(t *testing.T) {
	x := newWorld(t)
	x.add(0, 10_003)
	if full, failed, buffered := x.pending(); full != 3 || failed != 0 || buffered != 10_000 {
		t.Fatalf("after 10 003 calls: %d full, %d failed, %d buffered; want 3, 0 and 10 000", full, failed, buffered)
	}
	x.start(time.Hour)
	await(t, "the 10 000 written", func() bool { return x.store.count() == 10_000 })
	await(t, "the first WARN", func() bool { return len(x.warnings()) == 1 })
	if got := x.warnings()[0]; got != dropped(3, 0) {
		t.Errorf("WARN %+v; want %+v", got, dropped(3, 0))
	}
	x.w.mu.Lock()
	kept := cap(x.w.calls)
	x.w.mu.Unlock()
	if kept != 0 || !slices.Equal(x.store.written(), calls(0, 10_000)) {
		t.Errorf("the buffer keeps room for %d calls; want none, and the first 10 000 written in order", kept)
	}
}

// The buffer reaching 500 calls kicks a write at once, without waiting for
// the tick (§2.5); 499 wait for it.
func TestFiveHundredCallsAreWrittenWithoutWaitingForTheTick(t *testing.T) {
	x := newWorld(t)
	x.start(time.Hour)
	x.add(0, 499)
	if got := x.store.attempts(); len(got) != 0 {
		t.Fatalf("499 calls written in %v before the tick; want none", got)
	}
	x.add(499, 500)
	await(t, "the 500 written", func() bool { return x.store.count() == 500 })
	if got := x.store.attempts(); !slices.Equal(got, []int{500}) {
		t.Errorf("attempts %v; want one of 500", got)
	}
}

// A write is at most 500 calls a statement (§2.5): 1 200 go in three, in
// order.
func TestAWriteIsAtMostFiveHundredCallsAStatement(t *testing.T) {
	x := newWorld(t)
	x.add(0, 1200)
	x.start(time.Hour)
	await(t, "the 1 200 written", func() bool { return x.store.count() == 1200 })
	if got := x.store.attempts(); !slices.Equal(got, []int{500, 500, 200}) || !slices.Equal(x.store.written(), calls(0, 1200)) {
		t.Errorf("attempts %v; want 500, 500 and 200, in order", got)
	}
}

// A statement that fails is tried once more at once, not at a later tick
// (§2.5, R5): when that one succeeds, nothing is dropped.
func TestAFailedWriteIsTriedOnceMoreAtOnce(t *testing.T) {
	x := newWorld(t)
	failed := false // the writing goroutine's alone
	x.store.answer = func(context.Context, []domain.Call) error {
		if !failed {
			failed = true
			return errRefused
		}
		return nil
	}
	x.start(time.Hour)
	x.add(0, 500)
	await(t, "the 500 written on the second attempt", func() bool { return x.store.count() == 500 })
	if got := x.store.attempts(); !slices.Equal(got, []int{500, 500}) {
		t.Errorf("attempts %v; want 500 twice", got)
	}
	if full, failed, _ := x.pending(); full != 0 || failed != 0 || len(x.warnings()) != 0 {
		t.Errorf("%d full and %d failed, WARNs %v; want nothing dropped", full, failed, x.warnings())
	}
}

// A statement that fails twice drops its batch, counted as a write failed,
// and the next batch is written (§2.5, R5): a database away mostly fails
// the second try too, and keeping the batch would hold the buffer up. The
// first WARN tells it.
func TestABatchThatFailsTwiceIsDroppedAndCounted(t *testing.T) {
	x := newWorld(t)
	x.store.answer = refuse
	for n := range 500 {
		x.w.Add(failing(n))
	}
	x.add(500, 700)
	x.start(time.Hour)
	await(t, "the second batch written", func() bool { return x.store.count() == 200 })
	if got := x.store.attempts(); !slices.Equal(got, []int{500, 500, 200}) {
		t.Errorf("attempts %v; want the first batch twice, then the second", got)
	}
	await(t, "the first WARN", func() bool { return len(x.warnings()) == 1 })
	if got := x.warnings()[0]; got != dropped(0, 500) {
		t.Errorf("WARN %+v; want %+v", got, dropped(0, 500))
	}
}

// The drops are told in a WARN at most once a minute, on the injected
// runtime clock (§2.5, R5, R13): the first drop at once; a drop within the
// minute (59 s is not one) not before the minute has passed, then those
// within it in one WARN.
func TestTheWriterWarnsAtMostOnceAMinute(t *testing.T) {
	x := newWorld(t)
	x.store.answer = refuse
	x.start(time.Millisecond)
	x.w.Add(failing(1))
	await(t, "the first WARN", func() bool { return len(x.warnings()) == 1 })
	x.settle(failing(2), call(3))
	if got := x.warnings(); len(got) != 1 {
		t.Fatalf("WARNs %v within the minute; want one", got)
	}
	x.runtime.move(59 * time.Second)
	x.settle(failing(4), call(5))
	if got := x.warnings(); len(got) != 1 {
		t.Fatalf("WARNs %v 59 s on; want one", got)
	}
	x.runtime.move(time.Second)
	x.w.Add(call(6))
	await(t, "the second WARN once the minute has passed", func() bool { return len(x.warnings()) == 2 })
	if got := x.warnings()[1]; got != dropped(0, 2) {
		t.Errorf("WARN %+v; want %+v", got, dropped(0, 2))
	}
}

// Each tick looks whether a WARN is due, whether or not it wrote (re-109 m3
// ③): a drop counted within the minute is told once the minute has passed
// though nothing more comes to write. A tick reads the runtime clock as it
// begins, so the store moving it on while the refused call is written is
// seen by the ticks after alone, which have nothing to write.
func TestTheWriterWarnsOnATickWithNothingToWrite(t *testing.T) {
	x := newWorld(t)
	x.store.answer = func(ctx context.Context, batch []domain.Call) error {
		if slices.Contains(batch, failing(2)) {
			x.runtime.move(time.Minute)
		}
		return refuse(ctx, batch)
	}
	x.start(time.Millisecond)
	x.w.Add(failing(1))
	await(t, "the first WARN", func() bool { return len(x.warnings()) == 1 })
	x.w.Add(failing(2))
	await(t, "a WARN from a tick with nothing to write", func() bool { return len(x.warnings()) == 2 })
	if got := x.warnings()[1]; got != dropped(0, 1) {
		t.Errorf("WARN %+v; want %+v", got, dropped(0, 1))
	}
}

// Stop writes what the buffer still holds, then logs api call log stopped;
// nothing was dropped, so no WARN (§2.5). A call added after Stop is counted
// as the buffer full, kept nowhere, and told by no WARN (re-109 m3 ④).
func TestStopWritesTheBufferAndCountsTheCallsAfterIt(t *testing.T) {
	x := newWorld(t)
	x.start(time.Hour)
	x.add(0, 3)
	x.stop(context.Background(), 5*time.Second)
	if got := x.store.written(); !slices.Equal(got, calls(0, 3)) {
		t.Errorf("written %d calls; want the 3", len(got))
	}
	x.add(3, 5)
	if full, failed, buffered := x.pending(); full != 2 || failed != 0 || buffered != 0 {
		t.Errorf("after Stop, 2 calls: %d full, %d failed, %d buffered; want 2, 0 and 0", full, failed, buffered)
	}
	if got := x.lines(); !slices.Equal(got, []entry{stopped}) {
		t.Errorf("logged %v; want only %v", got, stopped)
	}
}

// Stop tells what was dropped and not yet told in a WARN of its own,
// whatever the minute, then api call log stopped (§2.5, R5, re-109 o8).
func TestStopWarnsOfTheDropsNotYetTold(t *testing.T) {
	x := newWorld(t)
	x.store.answer = refuse
	x.start(time.Millisecond)
	x.w.Add(failing(1))
	await(t, "the first WARN", func() bool { return len(x.warnings()) == 1 })
	x.settle(failing(2), call(3))
	x.stop(context.Background(), 5*time.Second)
	if got, want := x.lines(), []entry{dropped(0, 1), dropped(0, 1), stopped}; !slices.Equal(got, want) {
		t.Errorf("logged %v; want %v", got, want)
	}
}

// Stop keeps to its context (re-109 m3 ①②): once the context is done, the
// write in flight is cancelled, one of the last batches or a tick's, and not
// tried again; the calls not written count as write failures, told in the
// WARN; and Stop returns once the writing goroutine has ended, its last line
// logged. A store stuck until its context ends stands for a database that
// hangs; Stop's context is cancelled, not timed, so that the cause tells
// whose context ended the write.
func TestStopKeepsToItsContext(t *testing.T) {
	for _, tt := range []struct {
		name string
		// calls are those added; 500 kick a tick's write before Stop.
		calls int
	}{{"the last batch", 3}, {"a tick's write", 500}} {
		t.Run(tt.name, func(t *testing.T) {
			x := newWorld(t)
			entered := make(chan struct{}, 1)
			var mu sync.Mutex
			var causes []error
			x.store.answer = func(ctx context.Context, _ []domain.Call) error {
				select {
				case entered <- struct{}{}:
				default:
				}
				<-ctx.Done()
				mu.Lock()
				defer mu.Unlock()
				causes = append(causes, ctx.Err())
				return ctx.Err()
			}
			x.start(time.Hour)
			x.add(0, tt.calls)
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			var returned <-chan struct{}
			if tt.calls == 500 {
				awaitEntered(t, entered)
				returned = x.stopping(ctx)
			} else {
				returned = x.stopping(ctx)
				awaitEntered(t, entered)
			}
			cancel()
			select {
			case <-returned:
			case <-time.After(2 * time.Second):
				t.Fatal("Stop has not returned within 2s of its context's end")
			}
			mu.Lock()
			defer mu.Unlock()
			if !slices.Equal(causes, []error{context.Canceled}) || x.store.count() != 0 {
				t.Errorf("the attempts ended by %v, %d written; want one, ended by Stop's context (%v), none written",
					causes, x.store.count(), context.Canceled)
			}
			if got, want := x.lines(), []entry{dropped(0, tt.calls), stopped}; !slices.Equal(got, want) {
				t.Errorf("logged %v as Stop returned; want %v", got, want)
			}
		})
	}
}

// Stop is safe without Start (M8 P3a whole-branch review, minor 2): a writer
// never started has no writing goroutine to wait for, so Stop writes the
// last calls itself, in its caller's goroutine, as that goroutine would: on
// contexts of ctx, a batch that fails twice counted and told in a WARN, then
// api call log stopped. On a context already done it writes none.
func TestStopWithoutStartWritesTheBufferItself(t *testing.T) {
	for _, tt := range []struct {
		name    string
		done    bool
		written []domain.Call
		lines   []entry
	}{{"its context live", false, calls(0, 500), []entry{dropped(0, 1), stopped}}, {"its context done", true, nil, []entry{dropped(0, 501), stopped}}} {
		t.Run(tt.name, func(t *testing.T) {
			x := newWorld(t)
			x.store.answer = refuse
			x.add(0, 500)
			x.w.Add(failing(500))
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			if tt.done {
				cancel()
			}
			x.stop(ctx, 2*time.Second)
			if got := x.store.written(); !slices.Equal(got, tt.written) || !slices.Equal(x.lines(), tt.lines) {
				t.Errorf("written %d calls, logged %v; want %d, %v", len(got), x.lines(), len(tt.written), tt.lines)
			}
		})
	}
}

// awaitEntered returns once the store has entered a write.
func awaitEntered(t *testing.T, entered <-chan struct{}) {
	t.Helper()
	select {
	case <-entered:
	case <-time.After(5 * time.Second):
		t.Fatal("the store has not been written to within 5s")
	}
}

// Every call added is written or counted, none lost (re-109 m4, re-110 m4
// ②): goroutines add without a pause until Stop has returned, so that adds
// cross the moment it marks the writer stopped and takes the last calls, and
// a few more come after. The calls written and the counts, told and not,
// add up to the calls added. Only a race can split that one locked section;
// this runs in t5-repeat (-race -count=20).
func TestEveryCallAddedIsWrittenOrCounted(t *testing.T) {
	x := newWorld(t)
	x.start(time.Millisecond)
	var halt atomic.Bool
	var added atomic.Int64
	var adders sync.WaitGroup
	for range 8 {
		adders.Go(func() {
			n := int64(0)
			for !halt.Load() {
				x.w.Add(call(0))
				n++
			}
			added.Add(n)
		})
	}
	await(t, "2 000 calls written", func() bool { return x.store.count() >= 2000 })
	x.stop(context.Background(), 10*time.Second)
	halt.Store(true)
	adders.Wait()
	x.add(0, 3)
	counted := 0
	for _, w := range x.warnings() {
		counted += w.BufferFull + w.WriteFailed
	}
	full, failed, buffered := x.pending()
	total, written := int(added.Load())+3, x.store.count()
	t.Logf("%d added: %d written, %d told dropped, %d full and %d failed after", total, written, counted, full, failed)
	if written+counted+full+failed != total || buffered != 0 {
		t.Errorf("%d added; %d written, %d told dropped, %d full and %d failed not told, %d buffered: %d lost",
			total, written, counted, full, failed, buffered, total-written-counted-full-failed)
	}
}

// A call added while Stop writes the last batch counts as after Stop
// (re-110 m4 ①): the store adds one inside that write. A writer that marks
// itself stopped only once the last batch is written puts it in a buffer
// no one takes again, one call short; one that writes holding its lock
// holds that add, and Stop, past the bound.
func TestACallAddedAsStopWritesIsCounted(t *testing.T) {
	x := newWorld(t)
	var once sync.Once
	x.store.answer = func(context.Context, []domain.Call) error {
		once.Do(func() { x.w.Add(call(3)) })
		return nil
	}
	x.start(time.Hour)
	x.add(0, 3)
	x.stop(context.Background(), 2*time.Second)
	full, failed, buffered := x.pending()
	if got := x.store.written(); !slices.Equal(got, calls(0, 3)) || full+failed+buffered != 0 {
		t.Errorf("written %d, then %d full, %d failed, %d buffered; want the 3 written and nothing left", len(got), full, failed, buffered)
	}
	if got, want := x.lines(), []entry{dropped(1, 0), stopped}; !slices.Equal(got, want) {
		t.Errorf("logged %v; want %v: the call added as Stop wrote counted as after it", got, want)
	}
}
