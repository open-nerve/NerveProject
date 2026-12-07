package postgresadapter

// The chain's cells of two connections (M8 P2d spec §2.5, R2, R12, R17; re-107 I6 (b), m1, m2; re-108 I3 ②), and
// enqueuePing's second round (re-108 m8), which only this package can drive. Each transaction is the app's kind, READ
// COMMITTED (platform/postgres/tx.go), on a connection of its own, held open across the test's steps; the order is
// forced, never timed: a statement that must wait runs on, and "it waits" is read from pg_stat_activity, its backend's
// wait_event_type 'Lock' with the holder's among its pg_blocking_pids (the T2 probe's way, L/t2-probes.md §2); "it does
// not wait" is a statement under SET LOCAL lock_timeout that succeeds while the other transaction holds its lock.

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// fenceAt is the runtime moment of these tests: every moment is a parameter, compared with no clock.
var fenceAt = time.Date(2026, 12, 7, 9, 0, 0, 0, time.UTC)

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

// waitsOut runs fn in waiter, sees its backend wait for a lock holder's holds (pg_stat_activity: wait_event_type Lock,
// holder among its pg_blocking_pids), failing the test should fn answer first, that is not wait, or neither within
// 10 s; then ends holder as how says, receives fn's answer and commits waiter.
func (f *fence) waitsOut(waiter, holder *session, how error, fn func(ctx context.Context) error) {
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
			break
		}
	}
	holder.end(how)
	waiter.recv(out)
	waiter.end(nil)
}

// The fence (M8 P2d spec §2.5, R2): EndIfIdle's FOR UPDATE waits for a write that inserted a row of the webhook and
// has not committed, which holds its row FOR KEY SHARE (the foreign key's check), and for a test delivery's write,
// which holds it FOR UPDATE; once they commit its next statement sees their row, and the chain stays. The writer's KEY
// SHARE holds through another's update of the row's other columns, committed meanwhile without waiting (re-107 m1).
func TestChainFenceKeepsTheChainOfARowAWriteHasNotCommitted(t *testing.T) {
	for _, c := range []struct {
		name, holder string
		failures     int
		hold         func(f *fence, ctx context.Context, h uuid.UUID) error
		between      bool
	}{
		{"the writer first", "A (writer)", 0, (*fence).insert, false},
		{"a ping first", "A (ping)", 0, func(f *fence, ctx context.Context, h uuid.UUID) error {
			if _, found, err := f.store.LockWebhook(ctx, h); err != nil || !found {
				return fmt.Errorf("lock the webhook: %v, %v", found, err)
			}
			_, err := f.store.EnqueuePing(ctx, f.pending(h, true))
			return err
		}, false},
		{"an update of other columns between", "A (writer)", 3, (*fence).insert, true},
	} {
		t.Run(c.name, func(t *testing.T) {
			f := newFence(t)
			token := uuid.NewV7()
			h := f.hook(1, &token, fenceAt, c.failures)
			a := f.begin(c.holder)
			a.do(func(ctx context.Context) error { return c.hold(f, ctx, h) })
			if c.between {
				cleared := f.begin("C (ClearFailures)")
				cleared.noWait(func(ctx context.Context) error { return f.store.ClearFailures(ctx, h) })
				cleared.end(nil)
			}
			var more, stale bool
			f.waitsOut(f.begin("B (EndIfIdle)"), a, nil, func(ctx context.Context) (err error) {
				more, stale, err = f.store.EndIfIdle(ctx, h, token, fenceAt)
				return err
			})
			if got := f.state(h); !more || stale || !strings.HasPrefix(got, "chain="+token.String()+" ") ||
				!strings.Contains(got, " failures=0 since=- rows=1 ") {
				t.Errorf("more %v, stale %v; %s; want more, the chain kept over the row and no failure", more, stale, got)
			}
		})
	}
}

// The fence, the end first (M8 P2d spec §2.5, R2, re-107 I6 (b)): EndIfIdle ended the chain and has not committed; a
// write's insert waits for it, and the write's StartChains, a statement after, opens the chain anew: no row is left
// without one.
func TestChainFenceMakesAWriterWaitForAnEndThenStartTheChain(t *testing.T) {
	f := newFence(t)
	token := uuid.NewV7()
	h := f.hook(1, &token, fenceAt, 0)
	b := f.begin("B (EndIfIdle)")
	b.do(func(ctx context.Context) error {
		if more, stale, err := f.store.EndIfIdle(ctx, h, token, fenceAt); err != nil || more || stale {
			return fmt.Errorf("more %v, stale %v, %v; want the chain ended", more, stale, err)
		}
		return nil
	})
	var chains []app.Chain
	f.waitsOut(f.begin("A (writer)"), b, nil, func(ctx context.Context) (err error) {
		if err := f.insert(ctx, h); err != nil {
			return err
		}
		chains, err = f.store.StartChains(ctx, []uuid.UUID{h}, fenceAt)
		return err
	})
	if got := f.state(h); len(chains) != 1 || chains[0].WebhookID != h || chains[0].ChainID == token ||
		!strings.HasPrefix(got, "chain="+chains[0].ChainID.String()+" beat=00:00:00 wake=- ") || !strings.Contains(got, " rows=1 ") {
		t.Errorf("the writer's StartChains opened %+v; %s; want its chain opened anew over its row", chains, got)
	}
}

// StartChains waits for an update of the webhook's other columns, then, the row still without a chain, opens it (M8
// P2d spec §2.5, re-107 m1): the failure counted and the chain both stay.
func TestChainFenceStartsAChainAfterAnUpdateOfOtherColumns(t *testing.T) {
	f := newFence(t)
	h := f.hook(1, nil, fenceAt, 0)
	c := f.begin("C (RecordFailure)")
	c.do(func(ctx context.Context) error { return f.store.RecordFailure(ctx, h, fenceAt, time.Hour, false) })
	var chains []app.Chain
	f.waitsOut(f.begin("A (StartChains)"), c, nil, func(ctx context.Context) (err error) {
		chains, err = f.store.StartChains(ctx, []uuid.UUID{h}, fenceAt)
		return err
	})
	if got := f.state(h); len(chains) != 1 || chains[0].WebhookID != h || !strings.HasPrefix(got, "chain="+chains[0].ChainID.String()+" ") ||
		!strings.Contains(got, " failures=1 since=00:00:00 ") {
		t.Errorf("StartChains opened %+v; %s; want the chain opened and the failure kept", chains, got)
	}
}

// A chain starts once (M8 P2d spec §2.5, R2): of two StartChains of a webhook at once, the second waits for the first's
// lock, rechecks and answers nothing once the first commits; once it rolls back, the second opens the chain.
func TestChainStartsOnce(t *testing.T) {
	f := newFence(t)
	for n, how := range []error{nil, errRollBack} {
		h := f.hook(n+1, nil, fenceAt, 0)
		a := f.begin("A (StartChains)")
		var first, second []app.Chain
		a.do(func(ctx context.Context) (err error) {
			first, err = f.store.StartChains(ctx, []uuid.UUID{h}, fenceAt)
			return err
		})
		f.waitsOut(f.begin("B (StartChains)"), a, how, func(ctx context.Context) (err error) {
			second, err = f.store.StartChains(ctx, []uuid.UUID{h}, fenceAt)
			return err
		})
		opened, wantSecond := first, 0
		if how != nil {
			opened, wantSecond = second, 1
		}
		if len(first) != 1 || len(second) != wantSecond || !strings.HasPrefix(f.state(h), "chain="+opened[0].ChainID.String()+" ") {
			t.Errorf("A ended with %v: A opened %+v, B %+v; %s; want one chain, B's only once A rolled back", how, first, second, f.state(h))
		}
	}
}

// A write waits for another's chain (M8 P2d spec §2.5, R17, re-107 m2): A inserted a row and opened the chain, not
// committed; B's insert does not wait, B's StartChains waits for A, then answers nothing, and B commits as usual: two
// rows under A's chain.
func TestAWriterWaitsForAnotherWritersChainAndStartsNone(t *testing.T) {
	f := newFence(t)
	h := f.hook(1, nil, fenceAt, 0)
	a := f.begin("A (writer)")
	var first, second []app.Chain
	a.do(func(ctx context.Context) (err error) {
		if err := f.insert(ctx, h); err != nil {
			return err
		}
		first, err = f.store.StartChains(ctx, []uuid.UUID{h}, fenceAt)
		return err
	})
	b := f.begin("B (writer)")
	b.noWait(func(ctx context.Context) error { return f.insert(ctx, h) })
	f.waitsOut(b, a, nil, func(ctx context.Context) (err error) {
		second, err = f.store.StartChains(ctx, []uuid.UUID{h}, fenceAt)
		return err
	})
	if got := f.state(h); len(first) != 1 || len(second) != 0 || !strings.HasPrefix(got, "chain="+first[0].ChainID.String()+" ") ||
		!strings.Contains(got, " rows=2 ") {
		t.Errorf("A opened %+v, B %+v; %s; want A's chain alone over both rows", first, second, got)
	}
}

// A takeover leaves the old token stale (M8 P2d spec §2.5, R12, re-108 I3 ②): the reclaim, not committed, holds the
// row; the old token's EndIfIdle, or its Beat, waits, then reads the new token and answers that it does not hold the
// chain, writing nothing: the row keeps the reclaim's token, beat and version.
func TestChainTakeoverLeavesTheOldTokenStale(t *testing.T) {
	for _, c := range []struct {
		name string
		step func(f *fence, ctx context.Context, h, old uuid.UUID) (held bool, err error)
	}{
		{"EndIfIdle", func(f *fence, ctx context.Context, h, old uuid.UUID) (bool, error) {
			more, stale, err := f.store.EndIfIdle(ctx, h, old, fenceAt)
			return more || !stale, err
		}},
		{"Beat", func(f *fence, ctx context.Context, h, old uuid.UUID) (bool, error) {
			return f.store.Beat(ctx, h, old, fenceAt.Add(5*time.Second))
		}},
	} {
		t.Run(c.name, func(t *testing.T) {
			f := newFence(t)
			old := uuid.NewV7()
			h := f.hook(1, &old, fenceAt.Add(-time.Hour), 0)
			r := f.begin("R (ReclaimChains)")
			var taken []app.Chain
			var version string
			r.do(func(ctx context.Context) (err error) {
				if taken, err = f.store.ReclaimChains(ctx, fenceAt, fenceAt.Add(-2*time.Minute), 10); err != nil {
					return err
				}
				tx, _ := postgres.Tx(ctx)
				return tx.QueryRow(ctx, "SELECT xmin::text FROM webhooks WHERE id = $1", h).Scan(&version)
			})
			var held bool
			f.waitsOut(f.begin("B (the old token's "+c.name+")"), r, nil, func(ctx context.Context) (err error) {
				held, err = c.step(f, ctx, h, old)
				return err
			})
			if len(taken) != 1 || taken[0].ChainID == old {
				t.Fatalf("reclaimed %+v", taken)
			}
			want := fmt.Sprintf("chain=%s beat=00:00:00 wake=- failures=0 since=- rows=0 xmin=%s", taken[0].ChainID, version)
			if got := f.state(h); held || got != want {
				t.Errorf("the old token's %s held the chain: %v; %s; want not and %s", c.name, held, got, want)
			}
		})
	}
}

// A reclaim and a wake pass over a webhook another transaction holds (M8 P2d spec §2.5, R11, R12, re-108 I3 ②),
// taking the others at once (SKIP LOCKED), and take it once it is free: an expired chain while EndIfIdle holds its
// row FOR UPDATE; an expired chain and a due wake while an admin's write holds their rows FOR UPDATE.
func TestChainTakeoverAndWakePassOverARowAnotherHolds(t *testing.T) {
	relink := func(f *fence) (took, woke []uuid.UUID) {
		x := f.begin("X (relink)")
		defer x.end(nil)
		x.noWait(func(ctx context.Context) error {
			reclaimed, err := f.store.ReclaimChains(ctx, fenceAt, fenceAt.Add(-2*time.Minute), 10)
			woken, errWake := f.store.WakeChains(ctx, fenceAt, 10)
			for _, c := range reclaimed {
				took = append(took, c.WebhookID)
			}
			for _, c := range woken {
				woke = append(woke, c.WebhookID)
			}
			return errors.Join(err, errWake)
		})
		return took, woke
	}
	t.Run("an end holds it", func(t *testing.T) {
		f, ending := newFence(t), uuid.NewV7()
		h := f.hook(1, &ending, fenceAt.Add(-time.Hour), 0)
		e := f.begin("E (EndIfIdle)")
		e.do(func(ctx context.Context) error {
			if err := f.insert(ctx, h); err != nil {
				return err
			}
			if more, _, err := f.store.EndIfIdle(ctx, h, ending, fenceAt); err != nil || !more {
				return fmt.Errorf("EndIfIdle with a due row: more %v, %v", more, err)
			}
			return nil
		})
		took, _ := relink(f)
		e.end(nil)
		if later, _ := relink(f); len(took) != 0 || !slices.Equal(later, []uuid.UUID{h}) {
			t.Errorf("ReclaimChains while the end held the row: %v; once free: %v; want none, then %v", took, later, h)
		}
	})
	t.Run("an admin's write holds them", func(t *testing.T) {
		f, tokens := newFence(t), []uuid.UUID{uuid.NewV7(), uuid.NewV7()}
		stuck, loose := f.hook(1, &tokens[0], fenceAt.Add(-time.Hour), 0), f.hook(2, &tokens[1], fenceAt.Add(-time.Hour), 0)
		sleeping, awake := f.hook(3, nil, fenceAt, 0), f.hook(4, nil, fenceAt, 0)
		f.exec("UPDATE webhooks SET wake_at = $2 WHERE id = ANY($1)", []uuid.UUID{sleeping, awake}, fenceAt.Add(-time.Second))
		admin := f.begin("H (an admin's write)")
		admin.do(func(ctx context.Context) error {
			for _, id := range []uuid.UUID{stuck, sleeping} {
				if _, found, err := f.store.LockWebhook(ctx, id); err != nil || !found {
					return fmt.Errorf("lock %v: %v, %v", id, found, err)
				}
			}
			return nil
		})
		took, woke := relink(f)
		admin.end(errRollBack)
		tookLater, wokeLater := relink(f)
		if !slices.Equal(took, []uuid.UUID{loose}) || !slices.Equal(woke, []uuid.UUID{awake}) || !slices.Equal(tookLater, []uuid.UUID{stuck}) ||
			!slices.Equal(wokeLater, []uuid.UUID{sleeping}) {
			t.Errorf("while held: took %v, woke %v; once free: %v, %v; want %v and %v, then %v and %v", took, woke, tookLater, wokeLater, loose, awake,
				stuck, sleeping)
		}
	})
}

// endingRead is enqueuePing's queries, the store's, but each read of the pending test delivery comes after another
// connection ended it and committed: it finds none (re-108 m8).
type endingRead struct {
	pingQueries
	pool           *pgxpool.Pool
	inserts, reads int
}

func (q *endingRead) InsertPing(ctx context.Context, arg gen.InsertPingParams) (uuid.UUID, error) {
	q.inserts++
	return q.pingQueries.InsertPing(ctx, arg)
}

func (q *endingRead) PendingPing(ctx context.Context, webhookID uuid.UUID) (uuid.UUID, error) {
	q.reads++
	if _, err := q.pool.Exec(context.Background(), "DELETE FROM webhook_deliveries WHERE webhook_id = $1 AND ping", webhookID); err != nil {
		return uuid.UUID{}, err
	}
	return q.pingQueries.PendingPing(ctx, webhookID)
}

// lostEveryTime is enqueuePing's queries when each insert meets a pending test delivery and each read finds it gone.
type lostEveryTime struct{ inserts, reads int }

func (q *lostEveryTime) InsertPing(context.Context, gen.InsertPingParams) (uuid.UUID, error) {
	q.inserts++
	return uuid.UUID{}, pgx.ErrNoRows
}

func (q *lostEveryTime) PendingPing(context.Context, uuid.UUID) (uuid.UUID, error) {
	q.reads++
	return uuid.UUID{}, pgx.ErrNoRows
}

// EnqueuePing inserts again when the pending test delivery it met ends before its read (M8 P2d spec §2.5, R10, re-108
// m8): in a transaction, its second insert stores it and answers its own id, the one pending. Two rounds that each
// meet one and lose it are an error, not a loop.
func TestEnqueuePingInsertsAgainWhenThePendingOneEndsBeforeItIsRead(t *testing.T) {
	f := newFence(t)
	h := f.hook(1, nil, fenceAt, 0)
	if _, err := f.store.EnqueuePing(context.Background(), f.pending(h, true)); err != nil {
		t.Fatal(err)
	}
	again, q := f.pending(h, true), &endingRead{pool: f.pool}
	var id, left uuid.UUID
	err := postgres.NewTxManager(f.pool, 5*time.Second).WithinTx(context.Background(), func(ctx context.Context) (err error) {
		q.pingQueries = f.store.queries(ctx)
		id, err = enqueuePing(ctx, q, again)
		return err
	})
	scan := f.pool.QueryRow(context.Background(), "SELECT id FROM webhook_deliveries WHERE webhook_id = $1 AND ping", h).Scan(&left)
	if errors.Join(err, scan) != nil || id != again.ID || left != again.ID || q.inserts != 2 || q.reads != 1 {
		t.Errorf("answered %v, pending %v, %v; %d inserts, %d reads; want %v inserted in the second round", id, left, errors.Join(err, scan), q.inserts,
			q.reads, again.ID)
	}
	lost := &lostEveryTime{}
	if _, err := enqueuePing(context.Background(), lost, f.pending(h, true)); err == nil || lost.inserts != 2 || lost.reads != 2 {
		t.Errorf("lost twice: %v after %d inserts, %d reads; want an error after two rounds", err, lost.inserts, lost.reads)
	}
}
