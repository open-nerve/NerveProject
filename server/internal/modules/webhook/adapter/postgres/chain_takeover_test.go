package postgresadapter

// A chain's takeover, two connections (M8 P2d spec §2.5, R11, R12; re-108 I3 ②), on the sessions of
// chain_session_test.go; and enqueuePing's second round (re-108 m8), which only this package can drive.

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

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

// A takeover leaves the old token stale (M8 P2d spec §2.5, R12, re-108 I3 ②): the reclaim, not committed, holds the
// row; the old token's EndIfIdle, or its Beat, waits, then reads the new token and answers that it does not hold the
// chain, writing nothing: the row keeps the reclaim's token, beat and version.
func TestChainTakeoverLeavesTheOldTokenStale(t *testing.T) {
	for _, c := range []struct {
		name string
		step func(f *fence, ctx context.Context, h, old uuid.UUID) (held bool, err error)
	}{
		{"EndIfIdle", func(f *fence, ctx context.Context, h, old uuid.UUID) (bool, error) {
			more, stale, err := f.store.EndIfIdle(ctx, h, old, fenceNow)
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
			if more, _, err := f.store.EndIfIdle(ctx, h, ending, fenceNow); err != nil || !more {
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
