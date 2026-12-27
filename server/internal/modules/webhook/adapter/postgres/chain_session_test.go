package postgresadapter

// The sessions of the chain's cells of two connections (chain_fence_test.go, chain_takeover_test.go; M8 P2d spec §2.5).
// Each transaction is the app's kind, READ COMMITTED (platform/postgres/tx.go), on a connection of its own, held open
// across the test's steps; the order is forced, never timed: a statement that must wait runs on, and "it waits" is
// read from pg_stat_activity, its backend's wait_event_type 'Lock' with the holder's among its pg_blocking_pids (the
// T2 probe's way, L/t2-probes.md §2); "it does not wait" is a statement under SET LOCAL lock_timeout that succeeds
// while the other transaction holds its lock.

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// fenceAt is the runtime moment of these tests: every moment is a parameter, compared with no clock.
var fenceAt = time.Date(2026, 12, 7, 9, 0, 0, 0, time.UTC)

// fenceNow is the runtime clock EndIfIdle reads in these tests: fenceAt, whenever it reads it.
func fenceNow() time.Time { return fenceAt }

// fence is a database of its own with an owner and a workspace, and the store over a pool of 8 connections: enough for
// three sessions and the probes.
type fence struct {
	t                *testing.T
	pool             *pgxpool.Pool
	store            *Store
	owner, workspace uuid.UUID
}

func newFence(t *testing.T) *fence {
	t.Helper()
	pool, err := postgres.NewPool(context.Background(), config.DatabaseConfig{URL: pgtest.NewDatabase(t), MaxConns: 8})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	f := &fence{t: t, pool: pool, store: New(pool), owner: uuid.NewV7(), workspace: uuid.NewV7()}
	f.exec("INSERT INTO users (id, email, password, display_name) VALUES ($1, 'carol@corp.com', 'x', 'carol')", f.owner)
	f.exec("INSERT INTO workspaces (id, name, slug) VALUES ($1, 'Acme', 'acme')", f.workspace)
	return f
}

func (f *fence) exec(sql string, args ...any) {
	f.t.Helper()
	if _, err := f.pool.Exec(context.Background(), sql, args...); err != nil {
		f.t.Fatal(err)
	}
}

// hook inserts the webhook n, on: with failures in a row since fenceAt when failures is not 0, and a chain of token,
// its beat at beat, when token is not nil.
func (f *fence) hook(n int, token *uuid.UUID, beat time.Time, failures int) uuid.UUID {
	f.t.Helper()
	id := uuid.MustParse(fmt.Sprintf("0199a2b4-0000-7000-8000-%012x", n))
	f.exec(`INSERT INTO webhooks (id, workspace_id, url, secret_ciphertext, secret_key_id, owner_id, issue, consecutive_failures, failing_since,
			chain_id, chain_beat_at, created_at, updated_at)
		VALUES ($1, $2, $3, decode(repeat('01', 80), 'hex'), decode(repeat('ab', 16), 'hex'), $4, true, $5,
			CASE WHEN $5 > 0 THEN $8::timestamptz END, $6, CASE WHEN $6::uuid IS NOT NULL THEN $7::timestamptz END, $8, $8)`,
		id, f.workspace, fmt.Sprintf("https://hooks.example/%d", n), f.owner, failures, token, beat, fenceAt)
	return id
}

// pending is a pending delivery of the webhook hookID by the owner, due at fenceAt: a test delivery when ping, else an
// update of an issue.
func (f *fence) pending(hookID uuid.UUID, ping bool) app.PendingDelivery {
	d := app.PendingDelivery{ID: uuid.NewV7(), WebhookID: hookID, Due: fenceAt, Event: domain.External{ID: uuid.NewV7(), Type: domain.TypePing,
		OccurredAt: fenceAt, ActorID: &f.owner}}
	if !ping {
		d.Event.Type, d.Event.Resource = "issue.updated", domain.Resource{Kind: domain.KindIssue, ID: uuid.NewV7()}
	}
	return d
}

// insert inserts a pending delivery of the webhook hookID in the transaction ctx carries.
func (f *fence) insert(ctx context.Context, hookID uuid.UUID) error {
	return f.store.InsertDeliveries(ctx, []app.PendingDelivery{f.pending(hookID, false)})
}

// state is the webhook id's chain, its beat and wake_at from fenceAt, its failures, its pending rows and the row's
// version (xmin).
func (f *fence) state(id uuid.UUID) string {
	f.t.Helper()
	var s string
	if err := f.pool.QueryRow(context.Background(), `SELECT concat_ws(' ', 'chain=' || coalesce(chain_id::text, '-'),
			'beat=' || coalesce((chain_beat_at - $2::timestamptz)::text, '-'), 'wake=' || coalesce((wake_at - $2::timestamptz)::text, '-'),
			'failures=' || consecutive_failures, 'since=' || coalesce((failing_since - $2::timestamptz)::text, '-'),
			'rows=' || (SELECT count(*) FROM webhook_deliveries WHERE webhook_id = $1), 'xmin=' || xmin)
		FROM webhooks WHERE id = $1`, id, fenceAt).Scan(&s); err != nil {
		f.t.Fatal(err)
	}
	return s
}

// session is a transaction of the app's kind on a connection of its own, held open: it runs the steps the test hands
// it, in order, the store's methods seeing it through their context, and ends as the test says.
type session struct {
	f      *fence
	name   string
	pid    int32
	steps  chan func(context.Context)
	stop   chan error
	done   chan struct{}
	result error
}

// errRollBack ends a session that rolls back.
var errRollBack = errors.New("rolled back by the test")

// begin begins a session; the test's end cancels a statement of it still waiting and rolls it back.
func (f *fence) begin(name string) *session {
	f.t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	s := &session{f: f, name: name, steps: make(chan func(context.Context)), stop: make(chan error, 1), done: make(chan struct{})}
	began := make(chan int32, 1)
	go func() {
		defer close(s.done)
		s.result = postgres.NewTxManager(f.pool, 5*time.Second).WithinTx(ctx, func(ctx context.Context) error {
			tx, _ := postgres.Tx(ctx)
			var isolation string
			if err := tx.QueryRow(ctx, "SHOW transaction_isolation").Scan(&isolation); err != nil || isolation != "read committed" {
				return fmt.Errorf("isolation %q, %v; want read committed", isolation, err)
			}
			began <- int32(tx.Conn().PgConn().PID())
			for {
				select {
				case step := <-s.steps:
					step(ctx)
				case err := <-s.stop:
					return err
				case <-ctx.Done():
					return ctx.Err()
				}
			}
		})
	}()
	select {
	case s.pid = <-began:
	case <-s.done:
		f.t.Fatalf("%s: begin: %v", name, s.result)
	}
	f.t.Cleanup(func() { cancel(); <-s.done })
	return s
}

// run hands fn to the session as its next step; the answer is fn's error.
func (s *session) run(fn func(ctx context.Context) error) <-chan error {
	out := make(chan error, 1)
	s.steps <- func(ctx context.Context) { out <- fn(ctx) }
	return out
}

// recv fails the test unless out answers nil within 10 s.
func (s *session) recv(out <-chan error) {
	s.f.t.Helper()
	select {
	case err := <-out:
		if err != nil {
			s.f.t.Fatalf("%s: %v", s.name, err)
		}
	case <-time.After(10 * time.Second):
		s.f.t.Fatalf("%s did not answer within 10 s", s.name)
	}
}

// do runs fn as the session's next step and fails the test unless it returns nil within 10 s.
func (s *session) do(fn func(ctx context.Context) error) {
	s.f.t.Helper()
	s.recv(s.run(fn))
}

// noWait is do under SET LOCAL lock_timeout = '2s': it fails the test should fn wait for a lock, so fn took its locks,
// or passed over the rows, while another transaction held them.
func (s *session) noWait(fn func(ctx context.Context) error) {
	s.f.t.Helper()
	s.do(func(ctx context.Context) error {
		tx, _ := postgres.Tx(ctx)
		if _, err := tx.Exec(ctx, "SET LOCAL lock_timeout = '2s'"); err != nil {
			return err
		}
		err := fn(ctx)
		if postgres.LockNotAvailable(err) {
			return fmt.Errorf("waited for a lock: %w", err)
		}
		return err
	})
}

// end ends the session: how nil commits it, errRollBack rolls it back.
func (s *session) end(how error) {
	s.f.t.Helper()
	s.stop <- how
	select {
	case <-s.done:
		if !errors.Is(s.result, how) {
			s.f.t.Fatalf("%s: end: %v", s.name, s.result)
		}
	case <-time.After(10 * time.Second):
		s.f.t.Fatalf("%s did not end within 10 s", s.name)
	}
}

// waitsOut sees fn wait in waiter for a lock holder's holds (waits), then ends holder as how says, receives fn's answer
// and commits waiter.
func (f *fence) waitsOut(waiter, holder *session, how error, fn func(ctx context.Context) error) {
	f.t.Helper()
	out := f.waits(waiter, holder, fn)
	holder.end(how)
	waiter.recv(out)
	waiter.end(nil)
}

// waits runs fn in waiter and sees its backend wait for a lock holder's holds (pg_stat_activity: wait_event_type Lock,
// holder among its pg_blocking_pids), failing the test should fn answer first, that is not wait, or neither within
// 10 s. It answers fn's answer to come.
func (f *fence) waits(waiter, holder *session, fn func(ctx context.Context) error) <-chan error {
	f.t.Helper()
	out := waiter.run(fn)
	for start := time.Now(); ; time.Sleep(5 * time.Millisecond) {
		var event string
		var blocking []int32
		err := f.pool.QueryRow(context.Background(), `SELECT wait_event, pg_blocking_pids(pid) FROM pg_stat_activity
			WHERE pid = $1 AND wait_event_type = 'Lock'`, waiter.pid).Scan(&event, &blocking)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			f.t.Fatal(err)
		}
		if len(out) > 0 || time.Since(start) > 10*time.Second {
			f.t.Fatalf("%s did not wait for %s; it answered: %v", waiter.name, holder.name, len(out) > 0)
		}
		if slices.Contains(blocking, holder.pid) {
			f.t.Logf("%s (pid %d) waits: wait_event_type Lock, wait_event %s, blocked by %v: %s (pid %d)", waiter.name, waiter.pid, event, blocking,
				holder.name, holder.pid)
			return out
		}
	}
}
