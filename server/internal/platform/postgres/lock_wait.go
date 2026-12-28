package postgres

import (
	"context"
	"errors"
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
// held; or the end of a transaction's context amid such a wait (lockWatch).
func LockNotAvailable(err error) bool {
	var pgErr *pgconn.PgError
	return errors.Is(err, errOutOfTime) || errors.As(err, &pgErr) && pgErr.Code == "55P03"
}

// errOutOfTime is in WithinTx's error when the context of a transaction with
// a lock timeout ended while the transaction waited for a lock.
var errOutOfTime = errors.New("waited for a lock until its time was up")

const (
	// watchFrom is how long before the context's end the watch begins to
	// look: time enough to connect.
	watchFrom = 500 * time.Millisecond
	// lookEvery is how long it waits between two looks.
	lookEvery = 50 * time.Millisecond
)

// lockWatch tells of a transaction whose context ended whether it was waiting
// for a lock then. The lock timeout bounds each wait alone, and a transaction
// may have several, even in one statement that locks several rows; when the
// context ends first, pgx says no more than that it ended. So once the end is
// near the watch asks the database, on a connection of its own: the
// transaction's is busy waiting, and the pool may have none left, held by
// others that wait as well. A transaction that ends earlier, as nearly all
// do, costs a timer.
type lockWatch struct {
	timer   *time.Timer
	cancel  context.CancelFunc
	waiting atomic.Bool // at the last look
}

// watchLocks watches the transaction of the backend pid until ctx's deadline,
// or until stop.
func watchLocks(ctx context.Context, pool *pgxpool.Pool, pid uint32) *lockWatch {
	deadline, ok := ctx.Deadline()
	if !ok {
		return nil
	}
	w := &lockWatch{}
	// Not the transaction's context: what it carries, such as a tracer's
	// request, is not the watch's.
	watching, cancel := context.WithDeadline(context.Background(), deadline)
	w.cancel = cancel
	w.timer = time.AfterFunc(time.Until(deadline)-watchFrom, func() { w.watch(watching, pool.Config().ConnConfig, pid) })
	return w
}

// watch looks again and again until ctx is done. One that cannot ask knows
// nothing, and the transaction's error stays as it is.
func (w *lockWatch) watch(ctx context.Context, config *pgx.ConnConfig, pid uint32) {
	conn, err := pgx.ConnectConfig(ctx, config)
	if err != nil {
		return
	}
	defer func() {
		closing, cancel := context.WithTimeout(context.WithoutCancel(ctx), time.Second)
		defer cancel()
		_ = conn.Close(closing)
	}()
	for {
		var waiting bool
		if err := conn.QueryRow(ctx, "SELECT EXISTS (SELECT FROM pg_locks WHERE pid = $1 AND NOT granted)", pid).Scan(&waiting); err != nil {
			return
		}
		w.waiting.Store(waiting)
		select {
		case <-ctx.Done():
			return
		case <-time.After(lookEvery):
		}
	}
}

// stop ends the watch.
func (w *lockWatch) stop() {
	if w != nil {
		w.timer.Stop()
		w.cancel()
	}
}

// sawWait reports whether err, the transaction's, is its context's end amid a
// wait for a lock.
func (w *lockWatch) sawWait(err error) bool {
	return w != nil && w.waiting.Load() && errors.Is(err, context.DeadlineExceeded)
}
