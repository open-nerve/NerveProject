package app

import (
	"context"
	"log/slog"
	"sync"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
)

// The writer's bounds (M8 design 3.8, M8 P3a spec R5).
const (
	// maxBuffered is the most calls the buffer holds; a call added beyond is
	// dropped.
	maxBuffered = 10_000
	// maxBatch is the most calls a statement writes, and the calls in the
	// buffer that kick a write before the tick.
	maxBatch = 500
	// writeTimeout bounds each statement.
	writeTimeout = 2 * time.Second
	// warnEvery is the least time between two WARNs of calls dropped, on the
	// runtime clock.
	warnEvery = time.Minute
)

// Writer writes the call log in the background (M8 design 3.8, M8 P3a spec
// §2.5, R5). A request's call goes into a buffer in memory, Add touching
// neither the database nor anything that waits; one goroutine takes the
// buffer whole every tick, or as soon as it holds 500 calls, and writes it,
// 500 calls a statement, on a context of its own, apart from any business
// transaction. A process that crashes loses the calls in the buffer, about
// a second's.
//
// The calls it drops are counted two ways: the buffer full (or the writer
// stopped), and a batch failed twice (or cut short by Stop's deadline).
// Each tick, whether or not it wrote, logs those counted in a WARN, api
// call log dropped, at most once a minute on the runtime clock, and zeroes
// them; Stop logs those left in a WARN of its own, whatever the minute. A
// WARN that counts a batch failed tells the text of the last failure since
// the WARN before it (M8 P3a whole-branch review, minor 1): the store's
// error, for the database's its message and SQLSTATE alone (CallStore).
type Writer = batchWriter[domain.Call]

// workerContext is owned by the writer until its first Stop, even when
// Start was never called. Pending database statements share its deadline.
type workerContext struct {
	base   context.Context
	cancel context.CancelFunc
}

func newWorkerContext() workerContext {
	base, cancel := context.WithCancel(context.Background())
	return workerContext{base: base, cancel: cancel}
}

type batchWriter[T any] struct {
	kind       string
	writeBatch func(context.Context, []T) error
	logger     *slog.Logger
	runtimeNow func() time.Time
	kick       chan struct{}
	stop       chan stopping[T]
	// done closes once the first Stop's last lines are logged: as the
	// writing goroutine ends, or in Stop on a writer never started.
	done chan struct{}
	// base is the context of the ticks' writes: neither a request's, whose
	// id would put the statement on the request (re-109 o10), nor run's.
	// Stop's deadline cancels it.
	workerContext
	// warnedAt is the runtime clock's reading at the last WARN, the writing
	// goroutine's alone: Stop's, when the writer never started.
	warnedAt time.Time

	mu               sync.Mutex
	calls            []T
	started, stopped bool
	// The calls dropped since the last WARN: those the buffer could not
	// take, and those whose batch was not written, the last failure's
	// error with them.
	bufferFull, writeFailed int
	lastFailure             error
}

// stopping is what Stop hands the writing goroutine: its context and the
// last calls.
type stopping[T any] struct {
	ctx   context.Context
	calls []T
}

// NewWriter returns a writer to store, logging to logger, its ticks and the
// minute between WARNs on the runtime clock runtimeNow (M8 P3a spec R13).
// Calls added before Start wait in the buffer. Stop it, started or not, once
// or more: a second Stop waits for the first to have finished, or for its
// own context to end. Start it at most once; a Start after Stop does nothing
// (M8 P3b spec §2.2, R11).
func NewWriter(store CallStore, logger *slog.Logger, runtimeNow func() time.Time) *Writer {
	return newBatchWriter("api", store.InsertCalls, logger, runtimeNow)
}

func newBatchWriter[T any](kind string, writeBatch func(context.Context, []T) error, logger *slog.Logger, runtimeNow func() time.Time) *batchWriter[T] {
	return &batchWriter[T]{workerContext: newWorkerContext(), kind: kind, writeBatch: writeBatch, logger: logger, runtimeNow: runtimeNow, kick: make(chan struct{}, 1), stop: make(chan stopping[T]),
		done: make(chan struct{})}
}

// Add puts c in the buffer, or counts it as the buffer full when the buffer
// holds 10 000 calls already or the writer has stopped. Stop's WARN tells
// the calls added after Stop began that come before it, and nothing tells
// those after, as only a handler the HTTP drain gave up on adds one then
// (§2.5). The buffer grows as calls come, nothing allocated ahead; at 500
// calls Add kicks a write. It only takes the lock, which no write holds: a
// request's path never waits for the call log.
func (w *batchWriter[T]) Add(c T) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.stopped || len(w.calls) == maxBuffered {
		w.bufferFull++
		return
	}
	w.calls = append(w.calls, c)
	if len(w.calls) >= maxBatch {
		select {
		case w.kick <- struct{}{}:
		default:
		}
	}
}

// Start starts the writing goroutine, ticking every every, and returns. On
// a writer stopped it does nothing (M8 P3b spec §2.2): a goroutine started
// then would have nobody to stop it, and the calls added after Stop are
// counted as the buffer full with no tick to tell them.
func (w *batchWriter[T]) Start(every time.Duration) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.stopped {
		return
	}
	w.started = true
	go w.loop(every)
}

// Stop writes the calls the buffer holds and ends the writing goroutine
// (M8 P3a spec §2.5, R6, re-109 m3, m4). In one locked section it marks the
// writer stopped and takes the last calls, so that an Add racing it is
// either among them or counted as after it. The last calls are written in
// batches on contexts of ctx, each still at most 2 seconds; once ctx is done
// the write in flight, one of the last batches or a tick's, is cancelled,
// the calls not written are counted as failed, and the goroutine ends. Stop
// returns once it has ended: no statement of the writer's runs after, and
// its last lines are logged. It answers no error: what it could not write
// is dropped and counted. A writer never started has no goroutine to end
// (M8 P3a whole-branch review, minor 2): Stop writes the last calls itself,
// in its caller's goroutine, the same way, and returns. A second Stop finds
// the writer stopped in that locked section (M8 P3a limited review, minor
// 1; M8 P3b spec §2.2, R11): it takes nothing and writes nothing, and only
// waits for the first to have finished, or for its own ctx to end.
func (w *batchWriter[T]) Stop(ctx context.Context) {
	w.mu.Lock()
	if w.stopped {
		w.mu.Unlock()
		select {
		case <-w.done:
		case <-ctx.Done():
		}
		return
	}
	w.stopped = true
	started, last := w.started, w.calls
	w.calls = nil
	w.mu.Unlock()
	defer w.cancel()
	if !started {
		w.finish(ctx, last)
		close(w.done)
		return
	}
	unwatch := context.AfterFunc(ctx, w.cancel) // a tick's write in flight ends with ctx too
	defer unwatch()
	w.stop <- stopping[T]{ctx: ctx, calls: last}
	<-w.done
}

// finish writes the last calls on contexts of ctx, logs a WARN of the drops
// not yet told, then api call log stopped.
func (w *batchWriter[T]) finish(ctx context.Context, last []T) {
	w.write(ctx, last)
	w.warn(w.runtimeNow(), true)
	w.logger.Info(w.kind + " call log stopped")
}

// loop is the writing goroutine. A tick reads the runtime clock as it
// begins, takes the buffer whole, its array too, so that a peak's memory
// goes with it, writes it, then logs a WARN if one is due, whether or not it
// wrote (re-109 m3 ③). On Stop it writes the last calls on Stop's context,
// logs a WARN of the drops not yet told, then api call log stopped, and
// ends.
func (w *batchWriter[T]) loop(every time.Duration) {
	defer close(w.done)
	tick := time.NewTicker(every)
	defer tick.Stop()
	for {
		select {
		case <-tick.C:
		case <-w.kick:
		case s := <-w.stop:
			w.finish(s.ctx, s.calls)
			return
		}
		now := w.runtimeNow()
		w.mu.Lock()
		calls := w.calls
		w.calls = nil
		w.mu.Unlock()
		w.write(w.base, calls)
		w.warn(now, false)
	}
}

// write writes calls, at most 500 a statement, each on a context of ctx that
// ends after 2 seconds (R5). A statement that fails is tried once more at
// once: a second failure is mostly the database away, which waiting for the
// next tick would not bring back, and keeping the batch would hold the
// buffer up; then the batch is dropped and counted as failed. A retry is no
// harm when the first try did commit, as InsertCalls passes over the calls
// it holds already (re-109 m5). Once ctx is done, the batch it cut short and
// those after it are counted as failed, unwritten.
func (w *batchWriter[T]) write(ctx context.Context, calls []T) {
	for i := 0; i < len(calls); i += maxBatch {
		batch := calls[i:min(i+maxBatch, len(calls))]
		err := w.insert(ctx, batch)
		if err != nil && ctx.Err() == nil {
			err = w.insert(ctx, batch)
		}
		switch {
		case err == nil:
		case ctx.Err() != nil:
			w.failed(len(calls)-i, err)
			return
		default:
			w.failed(len(batch), err)
		}
	}
}

// insert writes batch in one statement on a context of ctx that ends after
// 2 seconds; none once ctx is done.
func (w *batchWriter[T]) insert(ctx context.Context, batch []T) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	return w.writeBatch(ctx, batch)
}

// failed counts n calls whose batch was not written, err the last failure.
func (w *batchWriter[T]) failed(n int, err error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.writeFailed += n
	w.lastFailure = err
}

// warn logs the calls dropped since the last WARN, and the text of the last
// failure among them if a batch failed, and zeroes the counts, when any
// were and, unless at stop, a minute has passed since that WARN on the
// runtime clock, now its reading (R5).
func (w *batchWriter[T]) warn(now time.Time, stop bool) {
	w.mu.Lock()
	full, failed, reason := w.bufferFull, w.writeFailed, w.lastFailure
	due := full+failed > 0 && (stop || w.warnedAt.IsZero() || now.Sub(w.warnedAt) >= warnEvery)
	if due {
		w.bufferFull, w.writeFailed, w.lastFailure = 0, 0, nil
	}
	w.mu.Unlock()
	if !due {
		return
	}
	w.warnedAt = now
	attrs := []any{slog.Int("buffer_full", full), slog.Int("write_failed", failed)}
	if reason != nil {
		attrs = append(attrs, slog.String("error", reason.Error()))
	}
	w.logger.Warn(w.kind+" call log dropped", attrs...)
}
