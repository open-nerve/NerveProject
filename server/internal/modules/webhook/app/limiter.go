package app

import (
	"sync"
	"time"
	"uuid"
)

// Limiter holds the chains in flight in this process, in two layers (M8 design 3.3, M8 P2d spec §2.8, R5), as
// WorkspaceSlots: at most perWorkspace chains of a workspace, c, the webhook queue's workers less one, at least one
// (M8 P2c re-106 I2 (a)); and the slow chains, those whose webhook had an attempt of SlowAttempt or more within the
// last hold, at most c in all, W − 1, and c − 1 of a workspace, at least one, so that a workspace's slow webhooks leave
// its healthy ones a slot. Slow is by duration alone (re-108 I1 H, I2): a fast failure is not slow, and a fast success
// clears no mark, which expires hold after the webhook's last slow attempt, on the runtime clock. Once the chains are
// known slow, the slow ones together hold at most W − 1 workers; a receiver's first slow attempt is still taken as a
// healthy chain's (R5 ①). A webhook needs no place of its own: its chain is its one drain (R2). One nerve process to a
// database is v0's premise: more would each hold their own.
type Limiter struct {
	perWorkspace int
	hold         time.Duration
	now          func() time.Time
	mu           sync.Mutex
	workspaces   map[uuid.UUID]int
	slow         int
	slowOf       map[uuid.UUID]int
	marks        map[uuid.UUID]time.Time
}

var _ WorkspaceSlots = (*Limiter)(nil)

// NewLimiter holds at most perWorkspace chains of a workspace in flight, c, which bootstrap derives from
// jobs.webhook_workers, at least one; a webhook is slow for hold after its last slow attempt (SlowHold, the module's),
// on now, the runtime clock (R13).
func NewLimiter(perWorkspace int, hold time.Duration, now func() time.Time) *Limiter {
	return &Limiter{perWorkspace: perWorkspace, hold: hold, now: now, workspaces: map[uuid.UUID]int{}, slowOf: map[uuid.UUID]int{},
		marks: map[uuid.UUID]time.Time{}}
}

// Take takes a slot for the chain of the webhook webhookID, of the workspace workspaceID, first forgetting the marks
// past their hold, those of webhooks turned off or deleted among them (re-108 m5 ③). A slow webhook's chain past the
// slow chains' caps, the instance's or its workspace's, is RefusedSlow; any chain past its workspace's cap is
// RefusedWorkspace; neither touches a mark. release gives the slot back once, however often it is called; slow marks
// the webhook at the runtime clock's moment, and false leaves its mark as it is (re-108 m5).
func (l *Limiter) Take(workspaceID, webhookID uuid.UUID) (release func(slow bool), refusal Refusal) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	for id, at := range l.marks {
		if now.Sub(at) >= l.hold {
			delete(l.marks, id)
		}
	}
	_, slow := l.marks[webhookID]
	switch {
	case slow && (l.slow >= l.perWorkspace || l.slowOf[workspaceID] >= max(1, l.perWorkspace-1)):
		return nil, RefusedSlow
	case l.workspaces[workspaceID] >= l.perWorkspace:
		return nil, RefusedWorkspace
	}
	l.workspaces[workspaceID]++
	if slow {
		l.slow++
		l.slowOf[workspaceID]++
	}
	var once sync.Once
	return func(slowAttempt bool) { once.Do(func() { l.give(workspaceID, webhookID, slow, slowAttempt) }) }, NotRefused
}

// give gives back the slot Take took, a slow chain's too when slow, forgetting a workspace with none in flight, and
// marks the webhook when its slice ended on a slow attempt.
func (l *Limiter) give(workspaceID, webhookID uuid.UUID, slow, slowAttempt bool) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.workspaces[workspaceID]--; l.workspaces[workspaceID] == 0 {
		delete(l.workspaces, workspaceID)
	}
	if slow {
		l.slow--
		if l.slowOf[workspaceID]--; l.slowOf[workspaceID] == 0 {
			delete(l.slowOf, workspaceID)
		}
	}
	if slowAttempt {
		l.marks[webhookID] = l.now()
	}
}
