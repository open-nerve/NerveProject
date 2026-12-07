package postgresadapter

// The fence and the start of a chain, two connections (M8 P2d spec §2.5, R2, R17; re-107 I6 (b), m1, m2), on the
// sessions of chain_session_test.go.

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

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
				more, stale, err = f.store.EndIfIdle(ctx, h, token, fenceNow)
				return err
			})
			if got := f.state(h); !more || stale || !strings.HasPrefix(got, "chain="+token.String()+" ") ||
				!strings.Contains(got, " failures=0 since=- rows=1 ") {
				t.Errorf("more %v, stale %v; %s; want more, the chain kept over the row and no failure", more, stale, got)
			}
		})
	}
}

// The fence judges what is due by a moment read once its lock is held (M8 P2d spec §2.5, R2; the whole-branch review's
// minor 1). The drain read its runtime clock, fenceAt, before its head's probes, which found nothing due; a writer read
// its own a millisecond later and inserted a row due then, which holds the webhook's row FOR KEY SHARE, and at its
// commit its start finds the chain there and opens none. EndIfIdle waits for the writer. The clock reads fenceAt until
// the writer commits and the writer's moment from then on, the earliest a real clock can read after a commit that
// followed that moment's read: so the statement after the fence sees the row due, and the chain stays over it.
func TestChainFenceJudgesTheRowsDueByAMomentReadOnceItsLockIsHeld(t *testing.T) {
	f := newFence(t)
	token := uuid.NewV7()
	h := f.hook(1, &token, fenceAt, 0)
	written := fenceAt.Add(time.Millisecond)
	var committing atomic.Bool
	a := f.begin("A (writer, its clock a millisecond after the drain's)")
	a.do(func(ctx context.Context) error {
		d := f.pending(h, false)
		d.Due = written
		if err := f.store.InsertDeliveries(ctx, []app.PendingDelivery{d}); err != nil {
			return err
		}
		return f.store.StartAtCommit(ctx, []uuid.UUID{h}, func(ctx context.Context, ids []uuid.UUID) error {
			committing.Store(true)
			started, err := f.store.StartChains(ctx, ids, written)
			if err == nil && len(started) != 0 {
				err = fmt.Errorf("the writer opened %+v; want none, the chain %s lives", started, token)
			}
			return err
		})
	})
	clock := func() time.Time {
		if committing.Load() {
			return written
		}
		return fenceAt
	}
	var more, stale bool
	f.waitsOut(f.begin("B (the drain's recheck: Head, then EndIfIdle)"), a, nil, func(ctx context.Context) (err error) {
		if _, state, err := f.store.Head(ctx, h, token, fenceAt); err != nil || state != app.HeadNone {
			return fmt.Errorf("Head %v, %v; want nothing due, the writer's row not committed", state, err)
		}
		more, stale, err = f.store.EndIfIdle(ctx, h, token, clock)
		return err
	})
	if got := f.state(h); !more || stale || !strings.HasPrefix(got, "chain="+token.String()+" beat=00:00:00 wake=- ") ||
		!strings.Contains(got, " rows=1 ") {
		t.Errorf("more %v, stale %v; %s; want more, the chain kept over the writer's row", more, stale, got)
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
		if more, stale, err := f.store.EndIfIdle(ctx, h, token, fenceNow); err != nil || more || stale {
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

// The chains of a write's publications start once, just before it commits (M8 P2d spec R17, the controller's ruling on
// T8's lock sweep): two publications of one transaction insert rows of C and A, then of B and A, and add their
// webhooks; nothing is started and no chain is read in the transaction until it commits, when one start runs in it over
// A, B and C, in id order, and opens their chains.
func TestTheChainsOfAWritesPublicationsStartOnceInIDOrderAtItsCommit(t *testing.T) {
	f := newFence(t)
	a, b, c := f.hook(1, nil, fenceAt, 0), f.hook(2, nil, fenceAt, 0), f.hook(3, nil, fenceAt, 0)
	var starts [][]uuid.UUID
	start := func(ctx context.Context, ids []uuid.UUID) error {
		starts = append(starts, slices.Clone(ids))
		_, err := f.store.StartChains(ctx, ids, fenceAt)
		return err
	}
	w := f.begin("writer")
	var chained int
	for _, ids := range [][]uuid.UUID{{c, a}, {b, a}} {
		w.do(func(ctx context.Context) error {
			for _, id := range ids {
				if err := f.insert(ctx, id); err != nil {
					return err
				}
			}
			if err := f.store.StartAtCommit(ctx, ids, start); err != nil {
				return err
			}
			tx, _ := postgres.Tx(ctx)
			return tx.QueryRow(ctx, "SELECT count(*) FROM webhooks WHERE chain_id IS NOT NULL").Scan(&chained)
		})
	}
	before := len(starts)
	w.end(nil)
	if before != 0 || chained != 0 || len(starts) != 1 || !slices.Equal(starts[0], []uuid.UUID{a, b, c}) {
		t.Fatalf("starts %v (%d before the commit, %d chains read in the transaction); want one of A, B and C at the commit alone", starts,
			before, chained)
	}
	for _, h := range []uuid.UUID{a, b, c} {
		if got := f.state(h); strings.HasPrefix(got, "chain=- ") {
			t.Errorf("%s: %s; want its chain opened", h, got)
		}
	}
}

// A write that rolls back starts no chain: the start it added never runs, and its row goes with it.
func TestAWriteThatRollsBackStartsNoChain(t *testing.T) {
	f := newFence(t)
	h := f.hook(1, nil, fenceAt, 0)
	ran := 0
	w := f.begin("writer")
	w.do(func(ctx context.Context) error {
		if err := f.insert(ctx, h); err != nil {
			return err
		}
		return f.store.StartAtCommit(ctx, []uuid.UUID{h}, func(ctx context.Context, ids []uuid.UUID) error {
			ran++
			_, err := f.store.StartChains(ctx, ids, fenceAt)
			return err
		})
	})
	w.end(errRollBack)
	if got := f.state(h); ran != 0 || !strings.HasPrefix(got, "chain=- ") || !strings.Contains(got, " rows=0 ") {
		t.Errorf("the start ran %d times; %s; want none, no chain and no row", ran, got)
	}
}
