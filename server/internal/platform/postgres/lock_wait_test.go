package postgres_test

import (
	"context"
	"errors"
	"net"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

// dialer opens a pool's connections, and what connects beside it as the pool
// does, and refuses those after the most it may. It counts what is dialled,
// the connections pgx cancels a statement on among them, and the sessions.
type dialer struct {
	dialled, sessions atomic.Int64
	most              int64       // 0: as many as are asked for
	hangs             atomic.Bool // nothing answers: each dial lasts until its context ends
}

func (d *dialer) dial(ctx context.Context, network, address string) (net.Conn, error) {
	n := d.dialled.Add(1)
	switch {
	case d.hangs.Load():
		<-ctx.Done()
		return nil, ctx.Err()
	case d.most > 0 && n > d.most:
		return nil, errors.New("no more connections")
	}
	return (&net.Dialer{}).DialContext(ctx, network, address)
}

// poolThrough is a pool of size on the database of notes that connects
// through d.
func poolThrough(t *testing.T, notes *pgxpool.Pool, size int32, d *dialer) *pgxpool.Pool {
	t.Helper()
	c := notes.Config()
	c.MaxConns, c.ConnConfig.DialFunc = size, d.dial
	c.ConnConfig.AfterConnect = func(context.Context, *pgconn.PgConn) error {
		d.sessions.Add(1)
		return nil
	}
	pool, err := pgxpool.NewWithConfig(t.Context(), c)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

// holdNote holds the row of a new note until the test ends.
func holdNote(t *testing.T, notes *pgxpool.Pool) {
	t.Helper()
	if err := insertNote(t.Context(), notes, 1); err != nil {
		t.Fatal(err)
	}
	tx, err := notes.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = tx.Rollback(context.Background()) })
	if _, err := tx.Exec(t.Context(), "SELECT FROM notes WHERE id = 1 FOR UPDATE"); err != nil {
		t.Fatal(err)
	}
}

// within runs statement in a transaction of tx that has left to live.
func within(tx *postgres.TxManager, pool *pgxpool.Pool, left time.Duration, statement string) error {
	ctx, cancel := context.WithTimeout(context.Background(), left)
	defer cancel()
	return tx.WithinTx(ctx, func(ctx context.Context) error {
		_, err := postgres.DB(ctx, pool).Exec(ctx, statement)
		return err
	})
}

const lockTheNote = "SELECT FROM notes WHERE id = 1 FOR UPDATE"

// However many transactions come to their end together, one connection beside
// the pool asks for all of them, and it is closed once none is left to ask
// for: so an operator can count on one more than the pool's. Each is told of
// its own wait: of these, every other one waits for a lock, and the rest work.
func TestTransactionsOutOfTimeTogetherAreAskedForOnOneConnection(t *testing.T) {
	t.Parallel()
	const together = 20
	notes, d := newNotes(t, 2), &dialer{}
	holdNote(t, notes)
	pool := poolThrough(t, notes, together, d)
	tx := postgres.NewTxManager(pool, commitTimeout, postgres.LockTimeout(5*time.Second))
	var transactions sync.WaitGroup
	for n := range together {
		transactions.Go(func() {
			waits, statement := n%2 == 0, "SELECT pg_sleep(10)"
			if waits {
				statement = lockTheNote
			}
			err := within(tx, pool, 1500*time.Millisecond, statement)
			if !errors.Is(err, context.DeadlineExceeded) || postgres.LockNotAvailable(err) != waits {
				t.Errorf("%s out of time: %v, want its context's end, LockNotAvailable %v", statement, err, waits)
			}
		})
	}
	transactions.Wait()
	if n := d.sessions.Load(); n != together+1 {
		t.Errorf("%d connections for a pool of %d; want one more", n, together)
	}
	// The pool's own were closed with the statements their contexts ended.
	soon, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	for left := -1; left != 0; time.Sleep(20 * time.Millisecond) {
		if err := notes.QueryRow(soon, `SELECT count(*) - $1 FROM pg_stat_activity
			WHERE datname = current_database() AND backend_type = 'client backend'`, notes.Stat().TotalConns()).Scan(&left); err != nil {
			t.Fatalf("%d connections beside the test's: %v", left, err)
		}
	}
}

// A transaction that begins with its end already near is not asked for at
// once: most are over in a few milliseconds, and each would connect. One that
// stays, waiting for a lock, is told of it.
func TestATransactionBegunNearItsEndIsAskedForOnlyIfItStays(t *testing.T) {
	t.Parallel()
	notes, d := newNotes(t, 2), &dialer{}
	holdNote(t, notes)
	pool := poolThrough(t, notes, 1, d)
	tx := postgres.NewTxManager(pool, commitTimeout, postgres.LockTimeout(5*time.Second))
	const left = 400 * time.Millisecond
	for range 50 {
		if err := within(tx, pool, left, "SELECT pg_sleep(0.002)"); err != nil {
			t.Fatal(err)
		}
	}
	if n := d.dialled.Load(); n != 1 {
		t.Errorf("%d connections for short transactions on a pool of one", n)
	}
	if err := within(tx, pool, left, lockTheNote); !postgres.LockNotAvailable(err) {
		t.Errorf("one that waits for a lock until its end: %v, want LockNotAvailable", err)
	}
}

// Where nerve cannot ask, it does not guess: the transaction's context ended,
// and that is all its error says.
func TestATransactionThatCannotBeAskedForIsNotSaidToWait(t *testing.T) {
	t.Parallel()
	notes, d := newNotes(t, 2), &dialer{most: 1}
	holdNote(t, notes)
	pool := poolThrough(t, notes, 1, d)
	tx := postgres.NewTxManager(pool, commitTimeout, postgres.LockTimeout(5*time.Second))
	if err := within(tx, pool, 800*time.Millisecond, lockTheNote); !errors.Is(err, context.DeadlineExceeded) || postgres.LockNotAvailable(err) {
		t.Errorf("out of time amid a wait nerve could not see: %v, want its context's end alone", err)
	}
	if n := d.dialled.Load(); n < 2 {
		t.Errorf("%d connections tried: nerve never asked", n)
	}
}

// A database that takes no more connections writes a line to its log for each
// one it refuses. So nerve, refused, waits a second before it tries again,
// however many transactions come to their end meanwhile; then it asks as
// before.
func TestAConnectionRefusedIsNotTriedAgainAtOnce(t *testing.T) {
	t.Parallel()
	const waiting = 6
	notes := newNotes(t, 2)
	holdNote(t, notes)
	var refuses atomic.Bool
	var refused atomic.Int64
	refuses.Store(true)
	c := notes.Config()
	c.MaxConns = waiting
	// Refused where the host is looked up, once a try; it is dialled once for
	// each of its addresses.
	asPooled := c.ConnConfig.LookupFunc
	c.ConnConfig.LookupFunc = func(ctx context.Context, host string) ([]string, error) {
		if refuses.Load() {
			refused.Add(1)
			return nil, errors.New("no more connections")
		}
		return asPooled(ctx, host)
	}
	// The pool's own are never refused, only what connects beside it.
	c.BeforeConnect = func(_ context.Context, own *pgx.ConnConfig) error {
		own.LookupFunc = asPooled
		return nil
	}
	pool, err := pgxpool.NewWithConfig(t.Context(), c)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	tx := postgres.NewTxManager(pool, commitTimeout, postgres.LockTimeout(5*time.Second))

	// One after another near their ends, for two seconds on end.
	var transactions sync.WaitGroup
	for n := range waiting {
		transactions.Go(func() {
			time.Sleep(time.Duration(n) * 300 * time.Millisecond)
			if err := within(tx, pool, 800*time.Millisecond, lockTheNote); !errors.Is(err, context.DeadlineExceeded) || postgres.LockNotAvailable(err) {
				t.Errorf("out of time while nerve could not ask: %v, want its context's end alone", err)
			}
		})
	}
	transactions.Wait()
	if n := refused.Load(); n < 2 || n > 3 {
		t.Errorf("tried %d times in two seconds, want once a second", n)
	}

	refuses.Store(false)
	if err := within(tx, pool, 1800*time.Millisecond, lockTheNote); !postgres.LockNotAvailable(err) {
		t.Errorf("out of time amid a wait, connections to be had again: %v, want LockNotAvailable", err)
	}
}
