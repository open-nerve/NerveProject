package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Querier runs statements: in the transaction WithinTx opened, or on the pool.
// sqlc's generated DBTX interface has the same methods, so repositories pass
// DB(ctx, pool) to their generated queries.
type Querier interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

type txKey struct{}

// Tx returns the original transaction carried by ctx, without falling back
// to a pool. Adapters that require an existing transaction use it at the
// composition root.
func Tx(ctx context.Context) (pgx.Tx, bool) {
	tx, ok := ctx.Value(txKey{}).(pgx.Tx)
	return tx, ok
}

// DB returns the transaction that TxManager.WithinTx put in ctx, or pool
// when ctx carries none: each statement then waits for a connection of its
// own, and one that gets none in its time says so (ErrPoolInUse).
func DB(ctx context.Context, pool *pgxpool.Pool) Querier {
	if tx, ok := Tx(ctx); ok {
		return tx
	}
	return pooled{pool}
}

// TxManager runs functions in transactions on one pool. It satisfies
// shared.TxManager by structure; the platform does not import shared.
//
// The statements of a transaction run under the caller's context and are
// cancelled with it, e.g. when the request deadline passes. COMMIT and
// ROLLBACK are not: they run under context.WithoutCancel, bounded by their own
// commitTimeout (database.commit_timeout). A transaction whose statements
// have all finished therefore commits even if the request is cancelled
// meanwhile, and a failed one is rolled back and its connection returned to
// the pool in a known state (M2 design 3.6). A COMMIT that gets no answer,
// within commitTimeout or because the connection breaks, has an unknown
// outcome, which its error says (ErrOutcomeUnknown). A ROLLBACK
// that fails is an infrastructure fault: WithinTx returns an error that wraps
// the failure and keeps only the text of fn's error, so a domain error behind
// it is answered as a logged 500, not as itself.
//
// Once the connection is closed there is nothing to roll back, the
// transaction having ended with it, and WithinTx returns fn's error as it is.
// pgx closes it when the context ends while a statement runs: that error is
// the context's own, so a client that went away or a budget that ran out is
// not taken for a fault. It is closed too when the server ends it under a
// statement, or the network breaks: that error is the statement's own, e.g.
// 57P01 admin_shutdown, a fault still, answered as a logged 500.
type TxManager struct {
	pool             *pgxpool.Pool
	commitTimeout    time.Duration
	begin            pgx.TxOptions
	lockTimeout      time.Duration
	locks            *lockWatcher // with a lockTimeout
	readOnlySnapshot bool
}

// Option sets how a TxManager begins its transactions.
type Option func(m *TxManager)

// LockTimeout makes each transaction the TxManager begins wait at most d,
// rounded up to whole milliseconds, for each lock it waits for: its BEGIN
// sets lock_timeout for the transaction alone (SET LOCAL), in the same
// round trip, before any statement of fn. A statement that waits longer
// fails with SQLSTATE 55P03 (LockNotAvailable), and the transaction rolls
// back (M4 design 3.5, 11.11). One whose context ends amid a wait, after
// others before it, fails as LockNotAvailable too (lockWatcher). d must be
// positive: PostgreSQL reads a lock_timeout of 0 as no limit.
func LockTimeout(d time.Duration) Option {
	return func(m *TxManager) {
		m.lockTimeout = d
	}
}

// ReadOnlySnapshot begins an independent transaction as REPEATABLE READ,
// READ ONLY. All reads, including authorization and directory lookups, must
// use its context. WithinTx joins an existing transaction without changing
// its isolation or access mode; callers must not nest snapshot lists in a
// write transaction.
func ReadOnlySnapshot() Option {
	return func(m *TxManager) { m.readOnlySnapshot = true }
}

// NewTxManager returns a TxManager on pool, with opts.
func NewTxManager(pool *pgxpool.Pool, commitTimeout time.Duration, opts ...Option) *TxManager {
	m := &TxManager{pool: pool, commitTimeout: commitTimeout}
	for _, opt := range opts {
		opt(m)
	}
	if m.readOnlySnapshot || m.lockTimeout > 0 {
		query := "BEGIN"
		if m.readOnlySnapshot {
			query += " ISOLATION LEVEL REPEATABLE READ READ ONLY"
		}
		if m.lockTimeout > 0 {
			query += fmt.Sprintf("; SET LOCAL lock_timeout = %d", (m.lockTimeout + time.Millisecond - 1).Milliseconds())
			m.locks = newLockWatcher(pool)
		}
		m.begin.BeginQuery = query
	}
	return m
}

// ErrOutcomeUnknown is in WithinTx's error when the COMMIT was sent and no
// answer to it came: the transaction may be committed, or not.
var ErrOutcomeUnknown = errors.New("no answer to the commit, which may have been made")

// WithinTx runs fn in a transaction and commits it when fn returns nil. The
// context fn receives carries the transaction; a nested WithinTx on it runs
// fn in the same transaction. Once fn has returned nil, the commit hooks
// registered in the transaction (BeforeCommit) run in it; a read-only
// snapshot transaction begun here takes none. fn's error, a hook's, or a
// panic rolls it back.
func (m *TxManager) WithinTx(ctx context.Context, fn func(ctx context.Context) error) error {
	if _, ok := Tx(ctx); ok {
		return fn(ctx)
	}
	told := watchPool(ctx, m.pool)
	tx, err := m.pool.BeginTx(ctx, m.begin)
	if err := told(err); err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	returned := false
	defer func() {
		if !returned { // fn or a hook panicked: roll back, then let the panic go on
			_ = m.end(ctx, tx.Rollback)
		}
	}()
	txCtx := context.WithValue(ctx, txKey{}, tx)
	var hooks *commitHooks
	if !m.readOnlySnapshot {
		hooks = &commitHooks{byKey: map[any]CommitHook{}}
		txCtx = context.WithValue(txCtx, hooksKey{}, hooks)
	}
	var watch *lockWatch
	if m.locks != nil {
		watch = m.locks.watch(ctx, tx.Conn().PgConn().PID())
		defer watch.stop()
	}
	err = fn(txCtx)
	if err == nil && hooks != nil {
		err = hooks.run(txCtx)
	}
	returned = true
	if err != nil {
		if watch.sawWait(err) {
			err = fmt.Errorf("%w: %w", errOutOfTime, err)
		}
		closed := tx.Conn().IsClosed() // read first: a Rollback that fails closes it too
		if rbErr := m.end(ctx, tx.Rollback); rbErr != nil && !closed {
			// fn's error keeps only its text: a domain error must not
			// hide the infrastructure fault behind its own answer. On a
			// connection already closed, Rollback fails always and only
			// gives the connection back to the pool.
			return fmt.Errorf("roll back transaction after %v: %w", err, rbErr) //nolint:errorlint // err keeps only its text, as said above
		}
		return err
	}
	closed := tx.Conn().IsClosed() // read first: pgx says the same of a connection the COMMIT broke on
	if err := m.end(ctx, tx.Commit); err != nil {
		if !closed && unanswered(err) {
			err = fmt.Errorf("%w: %w", ErrOutcomeUnknown, err)
		}
		return fmt.Errorf("commit transaction: %w", err)
	}
	return nil
}

// unanswered reports whether err, of a COMMIT on an open connection, leaves
// its outcome unknown. It does not when PostgreSQL answered: with an error,
// or by rolling back a transaction that had failed; one that ends the
// connection (FATAL, PANIC) says nothing of the COMMIT. Nor does it when
// pgx sent nothing, the connection being busy with rows left open. But pgx
// takes "conn closed" for one of those too, although it is also its error
// for a connection that broke after the COMMIT was sent.
func unanswered(err error) bool {
	var answer *pgconn.PgError
	if errors.As(err, &answer) {
		return answer.SeverityUnlocalized != "ERROR"
	}
	notSent := pgconn.SafeToRetry(err) && !errors.Is(err, pgconn.ErrConnClosed)
	return !notSent && !errors.Is(err, pgx.ErrTxCommitRollback)
}

// end runs COMMIT or ROLLBACK detached from ctx's cancellation, within the
// commit timeout.
func (m *TxManager) end(ctx context.Context, finish func(context.Context) error) error {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), m.commitTimeout)
	defer cancel()
	return finish(ctx)
}

// CommitHook is work a write transaction does once, just before it commits
// (BeforeCommit).
type CommitHook interface {
	BeforeCommit(ctx context.Context) error
}

// ErrNoCommitHooks is BeforeCommit's answer outside a write transaction:
// without a transaction, or in a read-only snapshot one begun on its own,
// there is no commit to run a hook before, and the work would be lost.
var ErrNoCommitHooks = errors.New("no write transaction to run the hook before its commit")

type hooksKey struct{}

// commitHooks are a write transaction's hooks, in the order they were
// registered, each under its key once.
type commitHooks struct {
	byKey map[any]CommitHook
	order []CommitHook
}

// run runs the hooks in their order; the first error stops them. A hook may
// register another, which runs after it.
func (h *commitHooks) run(ctx context.Context) error {
	for i := 0; i < len(h.order); i++ {
		if err := h.order[i].BeforeCommit(ctx); err != nil {
			return err
		}
	}
	return nil
}

// BeforeCommit is the hook registered under key in the write transaction
// ctx carries, registering newHook's first: the outermost WithinTx runs the
// transaction's hooks in it, in the order they were registered, once fn
// has returned nil and just before COMMIT, and a hook's error rolls the
// transaction back and is WithinTx's. A nested WithinTx, of any manager,
// registers on the outermost. Its purpose is narrow: work that must take
// its locks once in a transaction, in a fixed order, after everything else
// the transaction does, as starting the webhooks' chains (M8 P2d spec R17).
// Outside a write transaction it is ErrNoCommitHooks; a key holding a hook
// of another type is an error too.
func BeforeCommit[H CommitHook](ctx context.Context, key any, newHook func() H) (H, error) {
	var none H
	hooks, ok := ctx.Value(hooksKey{}).(*commitHooks)
	if !ok {
		return none, ErrNoCommitHooks
	}
	if registered, found := hooks.byKey[key]; found {
		h, same := registered.(H)
		if !same {
			return none, fmt.Errorf("the commit hook under %v is a %T", key, registered)
		}
		return h, nil
	}
	h := newHook()
	hooks.byKey[key] = h
	hooks.order = append(hooks.order, h)
	return h, nil
}
