package app

import (
	"sync"
	"testing"
	"time"
	"uuid"
)

// The limiter's tests are the package's own, so that the size of its table of marks can be read (M8 P2d spec §2.8).

// hold is SlowHold, the module's, as the tests give it.
const hold = 10 * time.Minute

// limiterClock is a runtime clock the test moves.
type limiterClock struct{ at time.Time }

func (c *limiterClock) now() time.Time { return c.at }

// newLimiterAt is a limiter of perWorkspace on a clock at a moment of its own.
func newLimiterAt(perWorkspace int) (*Limiter, *limiterClock) {
	c := &limiterClock{at: time.Date(2026, 12, 8, 9, 0, 0, 0, time.UTC)}
	return NewLimiter(perWorkspace, hold, c.now), c
}

// took takes the slot of the chain of webhook of workspace on l, failing the test unless it was free.
func took(t *testing.T, l *Limiter, workspace, webhook uuid.UUID) func(slow bool) {
	t.Helper()
	release, refusal := l.Take(workspace, webhook)
	if refusal != NotRefused || release == nil {
		t.Fatalf("Take(%s, %s) refused, %v; want the slot", workspace, webhook, refusal)
	}
	return release
}

// refusedFor fails the test unless l refuses the slot of the chain of webhook of workspace for want.
func refusedFor(t *testing.T, l *Limiter, workspace, webhook uuid.UUID, want Refusal) {
	t.Helper()
	if release, refusal := l.Take(workspace, webhook); refusal != want || release != nil {
		if release != nil {
			release(false)
		}
		t.Fatalf("Take(%s, %s) = %v; want %v and no release", workspace, webhook, refusal, want)
	}
}

// markSlow takes and gives back the slot of the webhook's chain, its slice ended on a slow attempt.
func markSlow(t *testing.T, l *Limiter, workspace, webhook uuid.UUID) {
	t.Helper()
	took(t, l, workspace, webhook)(true)
}

// A workspace has at most the limiter's number of chains in flight, c, the webhook queue's workers less one (M8 P2d
// spec R5, M8 P2c re-106 I2 (a)): one more is refused for its workspace, while another workspace's goes on; one given
// back lets the next in. No webhook's place is held: a chain is the only drain of its webhook.
func TestALimiterHoldsAWorkspacesChainsToItsNumber(t *testing.T) {
	l, _ := newLimiterAt(2)
	acme, globex := uuid.NewV7(), uuid.NewV7()
	first := took(t, l, acme, uuid.NewV7())
	took(t, l, acme, uuid.NewV7())
	third := uuid.NewV7()
	refusedFor(t, l, acme, third, RefusedWorkspace)
	took(t, l, globex, uuid.NewV7())
	took(t, l, globex, third)(false)
	first(false)
	took(t, l, acme, third)
	refusedFor(t, l, acme, uuid.NewV7(), RefusedWorkspace)
}

// The slow chains, those whose webhook had an attempt of a second or more within SlowHold, have caps of their own (M8
// P2d spec R5, re-107 I4 (B)): at most c a workspace less one, at least one, so that a workspace's slow webhooks leave
// its healthy ones a slot; and at most c in the instance, W − 1, so that once they are known slow, the workspaces'
// slow chains together leave the healthy ones a worker. A slow chain past either is refused for it; a healthy one of
// the same workspace is taken, up to the workspace's c.
func TestTheSlowChainsHaveCapsOfTheirOwn(t *testing.T) {
	t.Run("a workspace's", func(t *testing.T) {
		l, _ := newLimiterAt(4)
		acme, slow := uuid.NewV7(), []uuid.UUID{uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()}
		for _, w := range slow {
			markSlow(t, l, acme, w)
		}
		for _, w := range slow[:3] {
			took(t, l, acme, w)
		}
		refusedFor(t, l, acme, slow[3], RefusedSlow)
		took(t, l, acme, uuid.NewV7())
		refusedFor(t, l, acme, uuid.NewV7(), RefusedWorkspace)
	})
	t.Run("the instance's", func(t *testing.T) {
		l, _ := newLimiterAt(4)
		acme, globex, initech := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
		slow := map[uuid.UUID][]uuid.UUID{acme: {uuid.NewV7(), uuid.NewV7()}, globex: {uuid.NewV7(), uuid.NewV7()}, initech: {uuid.NewV7()}}
		for workspace, hooks := range slow {
			for _, w := range hooks {
				markSlow(t, l, workspace, w)
			}
		}
		var releases []func(bool)
		for _, workspace := range []uuid.UUID{acme, globex} {
			for _, w := range slow[workspace] {
				releases = append(releases, took(t, l, workspace, w))
			}
		}
		refusedFor(t, l, initech, slow[initech][0], RefusedSlow)
		took(t, l, initech, uuid.NewV7())
		releases[0](false)
		took(t, l, initech, slow[initech][0])
	})
	t.Run("one worker", func(t *testing.T) {
		l, _ := newLimiterAt(1)
		acme, globex, slow, other := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
		markSlow(t, l, acme, slow)
		markSlow(t, l, globex, other)
		took(t, l, acme, slow)
		refusedFor(t, l, globex, other, RefusedSlow)
		took(t, l, globex, uuid.NewV7())
	})
}

// slowNow tells whether l takes the webhook's chain as a slow one now: with one worker (c 1), another workspace's slow
// chain holding the instance's one slow slot, the webhook's chain is refused for it if it is slow, else it is taken,
// and given back from a slice of fast attempts, which leaves its mark as it is.
func slowNow(t *testing.T, l *Limiter, blocker, webhook uuid.UUID) bool {
	t.Helper()
	release := took(t, l, uuid.NewV7(), blocker)
	defer release(false)
	switch refusal := func() Refusal {
		r, refusal := l.Take(uuid.NewV7(), webhook)
		if r != nil {
			r(false)
		}
		return refusal
	}(); refusal {
	case RefusedSlow:
		return true
	case NotRefused:
		return false
	default:
		t.Fatalf("Take = %v; want it taken or refused as slow", refusal)
		return false
	}
}

// A webhook is slow from an attempt of a second or more until SlowHold has passed since its last one, on the runtime
// clock (M8 P2d spec R5, re-108 I1 H, m5): a slice ended on a slow attempt marks it; a slice of fast ones, a success
// among them, leaves the mark, so a receiver that answers slowly once, then fast a few times, then slowly again, is
// taken as slow all along; SlowHold after its last slow attempt it is healthy again. A refusal by the slow caps
// leaves the mark too.
func TestASlowWebhookStaysSlowForTheHoldAfterItsLastSlowAttempt(t *testing.T) {
	l, clock := newLimiterAt(1)
	blocker, alternating := uuid.NewV7(), uuid.NewV7()
	start := clock.at
	markSlow(t, l, uuid.NewV7(), blocker)
	if slowNow(t, l, blocker, alternating) {
		t.Fatal("a webhook never slow is taken as slow")
	}
	for minute, slow := range []bool{true, false, false, true, false, false, false} {
		clock.at = start.Add(time.Duration(minute) * time.Minute)
		markSlow(t, l, uuid.NewV7(), blocker)
		took(t, l, uuid.NewV7(), alternating)(slow)
		if !slowNow(t, l, blocker, alternating) {
			t.Fatalf("minute %d, after a slice whose last attempt was slow %t: healthy; want slow, its last slow attempt within %s", minute, slow,
				hold)
		}
	}
	clock.at = start.Add(3*time.Minute + hold - time.Nanosecond)
	markSlow(t, l, uuid.NewV7(), blocker)
	if !slowNow(t, l, blocker, alternating) {
		t.Fatalf("just under %s after its last slow attempt: healthy; want slow still", hold)
	}
	clock.at = start.Add(3*time.Minute + hold)
	markSlow(t, l, uuid.NewV7(), blocker)
	if slowNow(t, l, blocker, alternating) {
		t.Fatalf("%s after its last slow attempt, the refusal in between counting nothing: slow; want healthy again", hold)
	}
}

// A mark past SlowHold leaves the table at the next Take, whatever its webhook, so that the marks of the webhooks
// turned off or deleted do not stay (M8 P2d spec §2.8, re-108 m5 ③).
func TestExpiredMarksLeaveTheTable(t *testing.T) {
	l, clock := newLimiterAt(4)
	start, acme := clock.at, uuid.NewV7()
	for range 3 {
		markSlow(t, l, acme, uuid.NewV7())
	}
	clock.at = start.Add(time.Minute)
	kept := uuid.NewV7()
	markSlow(t, l, acme, kept)
	clock.at = start.Add(hold)
	took(t, l, acme, uuid.NewV7())(false)
	if _, ok := l.marks[kept]; len(l.marks) != 1 || !ok {
		t.Fatalf("%d marks %v after the first three's hold; want the fourth's alone", len(l.marks), l.marks)
	}
}

// release gives the slot back once, however often it is called: a second call frees no slot another chain holds.
func TestALimitersReleaseGivesTheSlotBackOnce(t *testing.T) {
	l, _ := newLimiterAt(1)
	workspace := uuid.NewV7()
	release := took(t, l, workspace, uuid.NewV7())
	release(false)
	release(false)
	took(t, l, workspace, uuid.NewV7())
	refusedFor(t, l, workspace, uuid.NewV7(), RefusedWorkspace)
}

// Chains racing for a workspace's slots get at most its number (run with -race): the limiter counts under its lock.
func TestALimiterGivesRacedSlotsToItsNumber(t *testing.T) {
	l, _ := newLimiterAt(8)
	workspace := uuid.NewV7()
	var wg sync.WaitGroup
	var mu sync.Mutex
	taken := 0
	for range 32 {
		wg.Go(func() {
			if _, refusal := l.Take(workspace, uuid.NewV7()); refusal == NotRefused {
				mu.Lock()
				taken++
				mu.Unlock()
			}
		})
	}
	wg.Wait()
	if taken != 8 {
		t.Fatalf("%d of 32 racing chains took a slot of their workspace; want 8", taken)
	}
}
