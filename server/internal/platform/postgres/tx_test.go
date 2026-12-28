package postgres_test

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

const commitTimeout = 2 * time.Second

// newNotes returns a pool of at most maxConns connections on a new database
// holding one table, notes.
func newNotes(t *testing.T, maxConns int32) *pgxpool.Pool {
	t.Helper()
	pool, err := postgres.NewPool(context.Background(), config.DatabaseConfig{URL: pgtest.NewEmptyDatabase(t), MaxConns: maxConns})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if _, err := pool.Exec(context.Background(), "CREATE TABLE notes (id int PRIMARY KEY)"); err != nil {
		t.Fatal(err)
	}
	return pool
}

func insertNote(ctx context.Context, pool *pgxpool.Pool, id int) error {
	_, err := postgres.DB(ctx, pool).Exec(ctx, "INSERT INTO notes (id) VALUES ($1)", id)
	return err
}

func countNotes(t *testing.T, pool *pgxpool.Pool) int {
	t.Helper()
	var n int
	if err := pool.QueryRow(context.Background(), "SELECT count(*) FROM notes").Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestWithinTxCommits(t *testing.T) {
	pool := newNotes(t, 4)
	tm := postgres.NewTxManager(pool, commitTimeout)

	err := tm.WithinTx(context.Background(), func(ctx context.Context) error {
		if err := insertNote(ctx, pool, 1); err != nil {
			return err
		}
		return insertNote(ctx, pool, 2)
	})

	if err != nil || countNotes(t, pool) != 2 {
		t.Errorf("WithinTx() = %v with %d notes, want nil and 2", err, countNotes(t, pool))
	}
}

func TestWithinTxRollsBackOnError(t *testing.T) {
	pool := newNotes(t, 4)
	tm := postgres.NewTxManager(pool, commitTimeout)
	boom := errors.New("boom")

	err := tm.WithinTx(context.Background(), func(ctx context.Context) error {
		if err := insertNote(ctx, pool, 1); err != nil {
			return err
		}
		return boom
	})

	if !errors.Is(err, boom) || countNotes(t, pool) != 0 {
		t.Errorf("WithinTx() = %v with %d notes, want boom and 0", err, countNotes(t, pool))
	}
}

func TestWithinTxRollsBackOnPanic(t *testing.T) {
	pool := newNotes(t, 1)
	tm := postgres.NewTxManager(pool, commitTimeout)

	func() {
		defer func() {
			if recover() == nil {
				t.Error("the panic did not reach the caller")
			}
		}()
		_ = tm.WithinTx(context.Background(), func(ctx context.Context) error {
			if err := insertNote(ctx, pool, 1); err != nil {
				return err
			}
			panic("boom")
		})
	}()

	// One connection: the count only runs if the rollback released it.
	if n := countNotes(t, pool); n != 0 {
		t.Errorf("notes after a panic = %d, want 0", n)
	}
}

func TestNestedWithinTxJoinsTheOuterTransaction(t *testing.T) {
	pool := newNotes(t, 4)
	tm := postgres.NewTxManager(pool, commitTimeout)
	boom := errors.New("boom")

	err := tm.WithinTx(context.Background(), func(ctx context.Context) error {
		if err := insertNote(ctx, pool, 1); err != nil {
			return err
		}
		inner := tm.WithinTx(ctx, func(ctx context.Context) error {
			var seen int
			// The inner call sees the outer insert: it runs in the same transaction.
			if err := postgres.DB(ctx, pool).QueryRow(ctx, "SELECT count(*) FROM notes").Scan(&seen); err != nil {
				return err
			}
			if seen != 1 {
				t.Errorf("inner transaction sees %d notes, want the outer insert", seen)
			}
			return insertNote(ctx, pool, 2)
		})
		if inner != nil {
			return inner
		}
		return boom
	})

	if !errors.Is(err, boom) || countNotes(t, pool) != 0 {
		t.Errorf("WithinTx() = %v with %d notes, want boom and 0: the outer rollback undoes the inner insert", err, countNotes(t, pool))
	}
}

// Outside a transaction DB runs each statement on the pool, committed at once,
// and gives its connection, the only one here, back: once Exec is done, once
// the rows are closed or read to their end, and once the row is scanned.
func TestDBOutsideATransactionIsThePool(t *testing.T) {
	pool := newNotes(t, 1)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	db := postgres.DB(ctx, pool)

	for id := range 2 {
		if _, err := db.Exec(ctx, "INSERT INTO notes (id) VALUES ($1)", id); err != nil {
			t.Fatal(err)
		}
	}
	rows, err := db.Query(ctx, "SELECT id FROM notes ORDER BY id")
	if err != nil {
		t.Fatal(err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[int])
	if err != nil || !slices.Equal(ids, []int{0, 1}) {
		t.Errorf("Query read %v, %v; want both notes", ids, err)
	}
	var n int
	if err := db.QueryRow(ctx, "SELECT count(*) FROM notes WHERE id < $1", 1).Scan(&n); err != nil || n != 1 {
		t.Errorf("QueryRow read %d, %v; want 1", n, err)
	}
	if err := db.QueryRow(ctx, "SELECT id FROM notes WHERE id = 7").Scan(&n); !errors.Is(err, pgx.ErrNoRows) {
		t.Errorf("QueryRow of no row = %v, want ErrNoRows", err)
	}
	if held := pool.Stat().AcquiredConns(); held != 0 {
		t.Errorf("%d connections held after the statements, want none", held)
	}
}

// The request deadline cancels statements, never the COMMIT of a transaction
// whose statements have all finished (M2 design 3.6).
func TestWithinTxCommitsAfterTheContextIsCancelled(t *testing.T) {
	pool := newNotes(t, 4)
	tm := postgres.NewTxManager(pool, commitTimeout)
	ctx, cancel := context.WithCancel(context.Background())

	err := tm.WithinTx(ctx, func(ctx context.Context) error {
		if err := insertNote(ctx, pool, 1); err != nil {
			return err
		}
		cancel() // e.g. the request deadline passes after the last statement
		return nil
	})

	if err != nil || countNotes(t, pool) != 1 {
		t.Errorf("WithinTx() = %v with %d notes, want nil and 1", err, countNotes(t, pool))
	}
}

// conflict stands for a module's domain error: a ProblemError by structure,
// which APIErrors.Write would answer as 409.
type conflict struct{}

func (conflict) Error() string       { return "the name is taken" }
func (conflict) ProblemStatus() int  { return 409 }
func (conflict) ProblemCode() string { return "things.taken" }

// A ROLLBACK that fails is an infrastructure fault: the domain error that
// caused it keeps its text but not its identity, so it is not answered as a
// 409 that hides the fault.
func TestWithinTxReportsAFailedRollback(t *testing.T) {
	pool := newNotes(t, 2)
	tm := postgres.NewTxManager(pool, commitTimeout)

	err := tm.WithinTx(context.Background(), func(ctx context.Context) error {
		var backend int
		if err := postgres.DB(ctx, pool).QueryRow(ctx, "SELECT pg_backend_pid()").Scan(&backend); err != nil {
			return err
		}
		// The pool's other connection ends this transaction's backend and
		// waits until it is gone: the ROLLBACK reads the server's FATAL.
		var gone bool
		if err := pool.QueryRow(context.Background(), "SELECT pg_terminate_backend($1, 5000)", backend).Scan(&gone); err != nil || !gone {
			return fmt.Errorf("terminate backend %d: %t, %w", backend, gone, err)
		}
		return conflict{}
	})

	var problem interface{ ProblemStatus() int }
	if err == nil || errors.As(err, &problem) {
		t.Fatalf("WithinTx() = %v, want an error that is no ProblemError", err)
	}
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != "57P01" {
		t.Errorf("WithinTx() = %v, want it to wrap the ROLLBACK's failure, 57P01 admin_shutdown", err)
	}
	if !strings.Contains(err.Error(), conflict{}.Error()) {
		t.Errorf("WithinTx() = %v, want the text of fn's error kept", err)
	}
}

// A failed statement, then a cancelled context: the ROLLBACK still runs, and
// the pool's only connection comes back usable.
func TestWithinTxRollsBackAfterAFailedStatementAndCancel(t *testing.T) {
	pool := newNotes(t, 1)
	tm := postgres.NewTxManager(pool, commitTimeout)
	ctx, cancel := context.WithCancel(context.Background())
	var backend int

	err := tm.WithinTx(ctx, func(ctx context.Context) error {
		if err := postgres.DB(ctx, pool).QueryRow(ctx, "SELECT pg_backend_pid()").Scan(&backend); err != nil {
			return err
		}
		if err := insertNote(ctx, pool, 1); err != nil {
			return err
		}
		err := insertNote(ctx, pool, 1) // duplicate key: the transaction is now aborted
		cancel()
		return err
	})

	if err == nil {
		t.Fatal("WithinTx() = nil, want the duplicate-key error")
	}
	var again int
	if err := pool.QueryRow(context.Background(), "SELECT pg_backend_pid()").Scan(&again); err != nil {
		t.Fatalf("the pool is not usable after the rollback: %v", err)
	}
	if again != backend {
		t.Errorf("backend %d after the rollback, want %d: the connection was not returned to the pool", again, backend)
	}
	if n := countNotes(t, pool); n != 0 {
		t.Errorf("notes = %d, want 0", n)
	}
}

// A statement that is still running when its context ends, at the deadline
// or cancelled, takes the connection with it (pgx closes it), and so the
// transaction: there is nothing to roll back, and that is no fault. WithinTx
// returns fn's error as it is, still the context's, by which its callers
// tell a client that went away, or a budget that ran out, from a failure.
// Nothing is written, and the pool, of one connection, opens another.
func TestWithinTxKeepsTheErrorOfAStatementItsContextEnded(t *testing.T) {
	for _, tt := range []struct {
		name  string
		ended func(ctx context.Context) (context.Context, context.CancelFunc)
		want  error
	}{
		{"at its deadline", func(ctx context.Context) (context.Context, context.CancelFunc) {
			return context.WithTimeout(ctx, 500*time.Millisecond)
		}, context.DeadlineExceeded},
		{"cancelled", func(ctx context.Context) (context.Context, context.CancelFunc) {
			ctx, cancel := context.WithCancel(ctx)
			time.AfterFunc(500*time.Millisecond, cancel)
			return ctx, cancel
		}, context.Canceled},
	} {
		t.Run(tt.name, func(t *testing.T) {
			pool := newNotes(t, 1)
			ctx, cancel := tt.ended(context.Background())
			defer cancel()
			var slept error

			err := postgres.NewTxManager(pool, commitTimeout).WithinTx(ctx, func(ctx context.Context) error {
				if err := insertNote(ctx, pool, 1); err != nil {
					return err
				}
				_, slept = postgres.DB(ctx, pool).Exec(ctx, "SELECT pg_sleep(30)")
				if tx, _ := postgres.Tx(ctx); !tx.Conn().IsClosed() {
					t.Errorf("the statement ended in %v with its connection open; want it ended while it ran", slept)
				}
				return slept
			})

			if err == nil || err != slept || !errors.Is(err, tt.want) {
				t.Errorf("WithinTx() = %v, want the statement's error as it is, %v", err, tt.want)
			}
			if n := countNotes(t, pool); n != 0 {
				t.Errorf("notes = %d, want 0", n)
			}
		})
	}
}

// A statement whose connection the server ends while it runs fails with the
// server's own error, a fault: WithinTx returns it as it is, no failure of a
// ROLLBACK that had nothing to roll back.
func TestWithinTxKeepsTheErrorOfAStatementTheServerEnded(t *testing.T) {
	pool := newNotes(t, 1)
	var ended error

	err := postgres.NewTxManager(pool, commitTimeout).WithinTx(context.Background(), func(ctx context.Context) error {
		_, ended = postgres.DB(ctx, pool).Exec(ctx, "SELECT pg_terminate_backend(pg_backend_pid())")
		return ended
	})

	var pgErr *pgconn.PgError
	if err == nil || err != ended || !errors.As(err, &pgErr) || pgErr.Code != "57P01" {
		t.Errorf("WithinTx() = %v, want the statement's own error, 57P01 admin_shutdown", err)
	}
	if n := countNotes(t, pool); n != 0 { // on another connection
		t.Errorf("notes = %d, want 0", n)
	}
}
