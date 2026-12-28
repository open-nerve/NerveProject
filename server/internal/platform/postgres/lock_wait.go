package postgres

import (
	"context"
	"errors"
	"maps"
	"slices"
	"sync"
	"sync/atomic"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// LockNotAvailable reports whether err, or an error it wraps, says that a lock
// was not to be had: lock_not_available (SQLSTATE 55P03), e.g. a statement's
// that waited for a lock longer than its transaction's lock timeout
// (LockTimeout), or that asked with NOWAIT for a lock another transaction
// held; or the end of a transaction's context amid such a wait (lockWatcher).
func LockNotAvailable(err error) bool {
	var pgErr *pgconn.PgError
	return errors.Is(err, errOutOfTime) || errors.As(err, &pgErr) && pgErr.Code == "55P03"
}

// errOutOfTime is in WithinTx's error when the context of a transaction with
// a lock timeout ended while the transaction waited for a lock.
var errOutOfTime = errors.New("waited for a lock until its time was up")

const (
	// watchFrom is how long before its context's end a transaction begins to
	// be asked for: time enough to connect. No connecting or asking takes
	// longer.
	watchFrom = 500 * time.Millisecond
	// lookEvery is how long the watcher waits between two looks. One that
	// begins with less than watchFrom left has as long before it is asked
	// for: nearly all are over by then.
	lookEvery = 50 * time.Millisecond
	// keptFor is how long the watcher's connection stays open with no
	// transaction left to ask for.
	keptFor = time.Second
	// retryAfter is how long the watcher waits to connect again after it could
	// not: a database that is full logs each connection it refuses.
	retryAfter = time.Second
)

// lockWatcher tells of a transaction whose context ended whether it was
// waiting for a lock then. The lock timeout bounds each wait alone, and a
// transaction may have several, even in one statement that locks several
// rows; when the context ends first, pgx says no more than that it ended. So
// the database is asked for the transactions whose end is near, on a
// connection beside the pool: a transaction's own is busy waiting, and the
// pool may have none left, held by others that wait as well. There is one
// such connection, whatever their number, and none while no end is near. A
// transaction that ends earlier, as nearly all do, costs a timer.
type lockWatcher struct {
	pool *pgxpool.Pool // whose way to connect it takes

	mu      sync.Mutex
	near    map[*lockWatch]struct{} // those to ask for
	running bool                    // whether run is

	retryAt time.Time // run's alone: no connecting before
}

// lockWatch is a transaction the lockWatcher may have to ask for.
type lockWatch struct {
	watcher *lockWatcher
	pid     uint32 // its backend's
	timer   *time.Timer
	over    bool        // guarded by watcher.mu
	waiting atomic.Bool // for a lock, at the last look
}

func newLockWatcher(pool *pgxpool.Pool) *lockWatcher {
	return &lockWatcher{pool: pool, near: map[*lockWatch]struct{}{}}
}

// watch has the transaction of the backend pid asked for when ctx's deadline
// is near, until stop.
func (w *lockWatcher) watch(ctx context.Context, pid uint32) *lockWatch {
	deadline, ok := ctx.Deadline()
	if !ok {
		return nil
	}
	t := &lockWatch{watcher: w, pid: pid}
	t.timer = time.AfterFunc(max(time.Until(deadline)-watchFrom, lookEvery), t.isNear)
	return t
}

// isNear adds t to those to ask for, and starts the watcher if it is not
// running.
func (t *lockWatch) isNear() {
	w := t.watcher
	w.mu.Lock()
	defer w.mu.Unlock()
	if t.over {
		return
	}
	w.near[t] = struct{}{}
	if !w.running {
		w.running = true
		go w.run()
	}
}

// stop ends the watch.
func (t *lockWatch) stop() {
	if t == nil {
		return
	}
	t.timer.Stop()
	t.watcher.mu.Lock()
	defer t.watcher.mu.Unlock()
	t.over = true
	delete(t.watcher.near, t)
}

// sawWait reports whether err, the transaction's, is its context's end amid a
// wait for a lock.
func (t *lockWatch) sawWait(err error) bool {
	return t != nil && t.waiting.Load() && errors.Is(err, context.DeadlineExceeded)
}

// run looks until there has been nothing to ask for some time.
func (w *lockWatcher) run() {
	for w.anyNear() {
		w.lookUntilIdle()
	}
}

// anyNear reports whether there is a transaction to ask for; without one, run
// is over.
func (w *lockWatcher) anyNear() bool {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.running = len(w.near) > 0
	return w.running
}

// lookUntilIdle looks again and again, on one connection, opened anew when it
// broke, and has closed it when it returns.
func (w *lockWatcher) lookUntilIdle() {
	var conn *pgx.Conn
	for last := time.Now(); time.Since(last) < keptFor; time.Sleep(lookEvery) {
		w.mu.Lock()
		near := slices.Collect(maps.Keys(w.near))
		w.mu.Unlock()
		if len(near) > 0 {
			conn = w.look(conn, near)
			last = time.Now()
		}
	}
	closeWithin(conn)
}

// look asks which of near are waiting for a lock, and returns the connection
// to ask on again, nil if there is none. When it cannot ask it knows nothing,
// and none is taken to wait: their errors stay as they are.
func (w *lockWatcher) look(conn *pgx.Conn, near []*lockWatch) *pgx.Conn {
	// Not a transaction's context: what that carries, such as a tracer's
	// request, is not the watcher's.
	ctx, cancel := context.WithTimeout(context.Background(), watchFrom)
	defer cancel()
	var waiting []uint32
	var err error
	if conn == nil {
		conn, err = w.connect(ctx)
	}
	if err == nil {
		waiting, err = waitingForALock(ctx, conn, near)
	}
	for _, t := range near {
		t.waiting.Store(slices.Contains(waiting, t.pid))
	}
	if err != nil {
		closeWithin(conn)
		return nil
	}
	return conn
}

// errNotYet is connect's error until retryAt.
var errNotYet = errors.New("could not connect a moment ago")

// connect opens the connection to ask on, as the pool opens its own, but not
// within retryAfter of a time it could not.
func (w *lockWatcher) connect(ctx context.Context) (*pgx.Conn, error) {
	if time.Now().Before(w.retryAt) {
		return nil, errNotYet
	}
	conn, err := pgx.ConnectConfig(ctx, w.pool.Config().ConnConfig)
	if err != nil {
		w.retryAt = time.Now().Add(retryAfter)
	}
	return conn, err
}

// waitingForALock are the backends among those of asked that wait for a lock.
func waitingForALock(ctx context.Context, conn *pgx.Conn, asked []*lockWatch) ([]uint32, error) {
	pids := make([]uint32, len(asked))
	for i, t := range asked {
		pids[i] = t.pid
	}
	rows, err := conn.Query(ctx, "SELECT pid FROM pg_locks WHERE pid = ANY($1) AND NOT granted", pids)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[uint32])
}

// closeWithin closes conn, if there is one, without waiting long.
func closeWithin(conn *pgx.Conn) {
	if conn == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), watchFrom)
	defer cancel()
	_ = conn.Close(ctx)
}
