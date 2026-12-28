package postgres

import (
	"context"
	"errors"
	"fmt"
	"sync/atomic"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ErrPoolInUse is in the error of a statement of DB, or of WithinTx, whose
// context ended before it had a connection, all of the pool's being in use:
// nothing was sent, and nothing is wrong but that nerve has too much to do.
// A context that ended while a connection was being made, as when the
// database cannot be reached, is no such wait.
var ErrPoolInUse = errors.New("waited for a connection until its time was up, the pool's all in use")

// pooled runs each statement on a connection of pool that it waits for and
// gives back, as the pool does, and has the error of one that got none say so
// (ErrPoolInUse).
type pooled struct{ pool *pgxpool.Pool }

func (p pooled) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	told := watchPool(ctx, p.pool)
	tag, err := p.pool.Exec(ctx, sql, args...)
	return tag, told(err)
}

func (p pooled) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	told := watchPool(ctx, p.pool)
	rows, err := p.pool.Query(ctx, sql, args...)
	return rows, told(err)
}

func (p pooled) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	told := watchPool(ctx, p.pool)
	return pooledRow{row: p.pool.QueryRow(ctx, sql, args...), told: told}
}

type pooledRow struct {
	row  pgx.Row
	told func(error) error
}

func (r pooledRow) Scan(dest ...any) error { return r.told(r.row.Scan(dest...)) }

// watchPool is called before a wait for a connection of pool, and told with
// the error of what waited, which it returns with ErrPoolInUse if that is why.
// The pool is looked at just before ctx ends, not once it has: those that have
// the connections often end with those that wait for them, having come
// together, and may have given them back by then.
func watchPool(ctx context.Context, pool *pgxpool.Pool) (told func(err error) error) {
	deadline, ok := ctx.Deadline()
	if !ok {
		return func(err error) error { return err }
	}
	var inUse atomic.Bool
	look := time.AfterFunc(time.Until(deadline)-lookEvery, func() {
		s := pool.Stat()
		inUse.Store(s.AcquiredConns() == s.MaxConns())
	})
	return func(err error) error {
		look.Stop()
		// Without a connection the error is the context's own; a statement's
		// that ended with it wraps it.
		if err != context.DeadlineExceeded || !inUse.Load() { //nolint:errorlint // as said above
			return err
		}
		return fmt.Errorf("%w: %w", ErrPoolInUse, err)
	}
}
