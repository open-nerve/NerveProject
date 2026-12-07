package postgres_test

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// noting is a commit hook that records its name in ran when it runs and inserts the note id in the transaction it is
// given, on pool's, failing with fail.
type noting struct {
	pool *pgxpool.Pool
	name string
	id   int
	ran  *[]string
	fail error
}

func (n *noting) BeforeCommit(ctx context.Context) error {
	if _, ok := postgres.Tx(ctx); !ok {
		return errors.New(n.name + " ran outside the transaction")
	}
	*n.ran = append(*n.ran, n.name)
	if err := insertNote(ctx, n.pool, n.id); err != nil {
		return err
	}
	return n.fail
}

// register registers, under key, a noting hook of name inserting id on pool, counting the hooks it makes in made.
func register(ctx context.Context, pool *pgxpool.Pool, key, name string, id int, ran *[]string, made *int) (*noting, error) {
	return postgres.BeforeCommit(ctx, key, func() *noting {
		*made++
		return &noting{pool: pool, name: name, id: id, ran: ran}
	})
}

// The hooks a write transaction registers run in their order, once fn has returned and just before the commit, in the
// transaction, whose writes, theirs among them, then commit.
func TestCommitHooksRunInTheirOrderJustBeforeTheCommit(t *testing.T) {
	pool := newNotes(t, 4)
	var ran []string
	var made int
	err := postgres.NewTxManager(pool, commitTimeout).WithinTx(context.Background(), func(ctx context.Context) error {
		for i, name := range []string{"b", "a", "c"} {
			if _, err := register(ctx, pool, name, name, 10+i, &ran, &made); err != nil {
				return err
			}
		}
		ran = append(ran, "fn")
		return insertNote(ctx, pool, 1)
	})
	if err != nil || !slices.Equal(ran, []string{"fn", "b", "a", "c"}) || countNotes(t, pool) != 4 {
		t.Errorf("WithinTx() = %v, ran %q, %d notes; want nil, fn then b, a and c, and 4", err, ran, countNotes(t, pool))
	}
}

// A key registers one hook in a transaction: registering it again answers the first, makes none, and the hook runs
// once.
func TestACommitHookIsRegisteredOncePerKey(t *testing.T) {
	pool := newNotes(t, 4)
	var ran []string
	var made int
	var first, again *noting
	err := postgres.NewTxManager(pool, commitTimeout).WithinTx(context.Background(), func(ctx context.Context) (err error) {
		if first, err = register(ctx, pool, "k", "first", 10, &ran, &made); err != nil {
			return err
		}
		again, err = register(ctx, pool, "k", "again", 11, &ran, &made)
		return err
	})
	if err != nil || again != first || made != 1 || !slices.Equal(ran, []string{"first"}) {
		t.Errorf("WithinTx() = %v, the second registration %p of %p, %d made, ran %q; want the first alone, run once", err, again, first, made, ran)
	}
}

// A hook's error rolls the transaction back, fn's writes and the hooks' before it, runs no hook after it, and is
// WithinTx's.
func TestACommitHooksErrorRollsTheTransactionBack(t *testing.T) {
	pool := newNotes(t, 4)
	boom := errors.New("boom")
	var ran []string
	var made int
	err := postgres.NewTxManager(pool, commitTimeout).WithinTx(context.Background(), func(ctx context.Context) error {
		if _, err := register(ctx, pool, "a", "a", 10, &ran, &made); err != nil {
			return err
		}
		failing, err := register(ctx, pool, "b", "b", 11, &ran, &made)
		if err != nil {
			return err
		}
		failing.fail = boom
		if _, err := register(ctx, pool, "c", "c", 12, &ran, &made); err != nil {
			return err
		}
		return insertNote(ctx, pool, 1)
	})
	if !errors.Is(err, boom) || !slices.Equal(ran, []string{"a", "b"}) || countNotes(t, pool) != 0 {
		t.Errorf("WithinTx() = %v, ran %q, %d notes; want boom, a and b alone, and 0", err, ran, countNotes(t, pool))
	}
}

// panicking is a commit hook that inserts the note id in the transaction it is given, on pool's, then panics.
type panicking struct {
	pool *pgxpool.Pool
	id   int
}

func (p *panicking) BeforeCommit(ctx context.Context) error {
	if err := insertNote(ctx, p.pool, p.id); err != nil {
		return err
	}
	panic("boom in the hook")
}

// A hook's panic rolls the transaction back, fn's writes and its own, and goes on to the caller, as fn's does
// (TestWithinTxRollsBackOnPanic; the whole-branch review of M8 P2d, minor 2). The pool has one connection, so the count
// after reads only once the rollback gave it back; it waits 5 s at most, and the pool closes only with its connection
// back: a transaction left open would keep it, and Close wait for it, for good.
func TestACommitHooksPanicRollsTheTransactionBack(t *testing.T) {
	pool, err := postgres.NewPool(context.Background(), config.DatabaseConfig{URL: pgtest.NewEmptyDatabase(t), MaxConns: 1})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if pool.Stat().AcquiredConns() == 0 {
			pool.Close()
		}
	})
	if _, err := pool.Exec(context.Background(), "CREATE TABLE notes (id int PRIMARY KEY)"); err != nil {
		t.Fatal(err)
	}
	var recovered any
	func() {
		defer func() { recovered = recover() }()
		_ = postgres.NewTxManager(pool, commitTimeout).WithinTx(context.Background(), func(ctx context.Context) error {
			if _, err := postgres.BeforeCommit(ctx, "p", func() *panicking { return &panicking{pool: pool, id: 10} }); err != nil {
				return err
			}
			return insertNote(ctx, pool, 1)
		})
	}()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var notes int
	err = pool.QueryRow(ctx, "SELECT count(*) FROM notes").Scan(&notes)
	if recovered != "boom in the hook" || err != nil || notes != 0 {
		t.Errorf("recovered %v; %d notes, %v; want the hook's panic, and 0 notes on the connection given back", recovered, notes, err)
	}
}

// A nested WithinTx, of a write manager or of a read-only snapshot one, joins the outermost transaction: its hooks
// are the outermost's, which run at its commit, not when the nested one returns.
func TestANestedWithinTxRegistersOnTheOutermost(t *testing.T) {
	pool := newNotes(t, 4)
	var ran []string
	var made int
	var atNestedReturn []string
	outer, inner := postgres.NewTxManager(pool, commitTimeout), postgres.NewTxManager(pool, commitTimeout)
	snapshot := postgres.NewTxManager(pool, commitTimeout, postgres.ReadOnlySnapshot())
	err := outer.WithinTx(context.Background(), func(ctx context.Context) error {
		if err := inner.WithinTx(ctx, func(ctx context.Context) error {
			_, err := register(ctx, pool, "a", "a", 10, &ran, &made)
			return err
		}); err != nil {
			return err
		}
		if err := snapshot.WithinTx(ctx, func(ctx context.Context) error {
			_, err := register(ctx, pool, "b", "b", 11, &ran, &made)
			return err
		}); err != nil {
			return err
		}
		atNestedReturn = slices.Clone(ran)
		return nil
	})
	if err != nil || len(atNestedReturn) != 0 || !slices.Equal(ran, []string{"a", "b"}) || countNotes(t, pool) != 2 {
		t.Errorf("WithinTx() = %v, ran %q when the nested returned and %q in all, %d notes; want nil, none, then a and b, and 2", err,
			atNestedReturn, ran, countNotes(t, pool))
	}
}

// No hook outside a write transaction: without a transaction, or in a read-only snapshot one begun on its own, a hook
// has no commit to run before, so registering one is ErrNoCommitHooks and makes none, rather than work silently lost.
func TestNoCommitHookOutsideAWriteTransaction(t *testing.T) {
	pool := newNotes(t, 4)
	var ran []string
	var made int
	ctx := context.Background()
	_, outside := register(ctx, pool, "a", "a", 10, &ran, &made)
	var inSnapshot error
	err := postgres.NewTxManager(pool, commitTimeout, postgres.ReadOnlySnapshot()).WithinTx(ctx, func(ctx context.Context) error {
		_, inSnapshot = register(ctx, pool, "b", "b", 11, &ran, &made)
		return nil
	})
	if !errors.Is(outside, postgres.ErrNoCommitHooks) || !errors.Is(inSnapshot, postgres.ErrNoCommitHooks) || err != nil || made != 0 || len(ran) != 0 {
		t.Errorf("outside %v, in a snapshot %v (WithinTx %v), %d made, ran %q; want ErrNoCommitHooks twice and none", outside, inSnapshot, err,
			made, ran)
	}
}
