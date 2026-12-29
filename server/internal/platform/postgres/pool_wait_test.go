package postgres_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

// uses are the ways a statement comes to a connection of a pool.
var uses = map[string]func(ctx context.Context, tx *postgres.TxManager, pool *pgxpool.Pool, statement string) error{
	"a transaction": func(ctx context.Context, tx *postgres.TxManager, pool *pgxpool.Pool, statement string) error {
		return tx.WithinTx(ctx, func(ctx context.Context) error {
			_, err := postgres.DB(ctx, pool).Exec(ctx, statement)
			return err
		})
	},
	"Exec": func(ctx context.Context, _ *postgres.TxManager, pool *pgxpool.Pool, statement string) error {
		_, err := postgres.DB(ctx, pool).Exec(ctx, statement)
		return err
	},
	"Query": func(ctx context.Context, _ *postgres.TxManager, pool *pgxpool.Pool, statement string) error {
		rows, err := postgres.DB(ctx, pool).Query(ctx, statement)
		if err != nil {
			return err
		}
		rows.Close()
		return rows.Err()
	},
	"QueryRow": func(ctx context.Context, _ *postgres.TxManager, pool *pgxpool.Pool, statement string) error {
		var any string
		return postgres.DB(ctx, pool).QueryRow(ctx, statement).Scan(&any)
	},
}

// A statement whose time is up before it had a connection, all of the pool's
// being in use, says so, in a transaction or alone: nerve is busy, and nothing
// is wrong. It says so too when one of them ends just before it, closed as its
// context's end leaves it, and there is no time to make another. One that was
// cancelled, one that had a connection and worked until its end, and one that
// waited for a connection to be made, as when the database cannot be reached,
// do not.
func TestAStatementThatGotNoConnectionSaysThePoolIsInUse(t *testing.T) {
	t.Parallel()
	const left = 300 * time.Millisecond
	for name, use := range uses {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			d := &dialer{}
			pool := poolThrough(t, newNotes(t, 1), 1, d)
			tx := postgres.NewTxManager(pool, commitTimeout, postgres.LockTimeout(5*time.Second))
			ctx, cancel := context.WithTimeout(t.Context(), left)
			defer cancel()
			if err := use(ctx, tx, pool, "SELECT pg_sleep(10)::text"); !errors.Is(err, context.DeadlineExceeded) || errors.Is(err, postgres.ErrPoolInUse) {
				t.Errorf("at work until its end: %v, want its context's end alone", err)
			}

			held, err := pool.Acquire(t.Context())
			if err != nil {
				t.Fatal(err)
			}
			waiting, cancel := context.WithTimeout(t.Context(), left)
			defer cancel()
			if err := use(waiting, tx, pool, "SELECT 'x'"); !errors.Is(err, context.DeadlineExceeded) || !errors.Is(err, postgres.ErrPoolInUse) {
				t.Errorf("without a connection until its end: %v, want its context's end, the pool in use", err)
			}
			leaving, cancel := context.WithCancel(t.Context())
			time.AfterFunc(left, cancel)
			if err := use(leaving, tx, pool, "SELECT 'x'"); !errors.Is(err, context.Canceled) || errors.Is(err, postgres.ErrPoolInUse) {
				t.Errorf("cancelled without a connection: %v, want that alone", err)
			}
			d.hangs.Store(true)
			late, cancel := context.WithTimeout(t.Context(), left)
			defer cancel()
			time.AfterFunc(left-20*time.Millisecond, func() {
				_ = held.Conn().Close(context.Background())
				held.Release()
			})
			if err := use(late, tx, pool, "SELECT 'x'"); !errors.Is(err, postgres.ErrPoolInUse) {
				t.Errorf("with a connection to make just before its end: %v, want the pool in use", err)
			}

			away := &dialer{}
			away.hangs.Store(true)
			unreachable := poolThrough(t, pool, 1, away)
			asking, cancel := context.WithTimeout(t.Context(), left)
			defer cancel()
			if err := use(asking, postgres.NewTxManager(unreachable, commitTimeout), unreachable, "SELECT 'x'"); !errors.Is(err, context.DeadlineExceeded) ||
				errors.Is(err, postgres.ErrPoolInUse) || away.dialled.Load() == 0 {
				t.Errorf("without a database until its end: %v after %d dials, want its context's end alone", err, away.dialled.Load())
			}
		})
	}
}
