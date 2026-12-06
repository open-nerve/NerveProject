package app

import (
	"sync"
	"uuid"
)

// Limiter holds the deliveries in flight in this process, two layers (M8
// design 3.3, M8 P2c spec §2.10 step 2, R12, re-106 I2 (a)): at most one a
// webhook, so that a receiver that never answers holds one of the webhook
// queue's workers alone; and at most perWorkspace a workspace, the queue's
// workers less one, so that one workspace's black holes leave a worker to
// the others. A delivery it refuses snoozes; none waits on it. One nerve
// process to a database is v0's premise: more would each hold their own.
type Limiter struct {
	perWorkspace int
	mu           sync.Mutex
	webhooks     map[uuid.UUID]bool
	workspaces   map[uuid.UUID]int
}

// NewLimiter holds at most perWorkspace deliveries of a workspace in
// flight; bootstrap derives it from jobs.webhook_workers, at least one.
func NewLimiter(perWorkspace int) *Limiter {
	return &Limiter{perWorkspace: perWorkspace, webhooks: map[uuid.UUID]bool{}, workspaces: map[uuid.UUID]int{}}
}

// Take takes the place of the webhook webhookID and one of its workspace
// workspaceID's, both or neither: ok is false when either is taken.
// release gives both back, once however often it is called; the caller
// defers it, so that an error, a timeout or a panic, which River recovers,
// gives them back too (re-106 m4).
func (l *Limiter) Take(webhookID, workspaceID uuid.UUID) (release func(), ok bool) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.webhooks[webhookID] || l.workspaces[workspaceID] >= l.perWorkspace {
		return nil, false
	}
	l.webhooks[webhookID] = true
	l.workspaces[workspaceID]++
	var once sync.Once
	return func() { once.Do(func() { l.give(webhookID, workspaceID) }) }, true
}

// give gives back the places Take took, forgetting a workspace with none
// in flight.
func (l *Limiter) give(webhookID, workspaceID uuid.UUID) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.webhooks, webhookID)
	if l.workspaces[workspaceID]--; l.workspaces[workspaceID] == 0 {
		delete(l.workspaces, workspaceID)
	}
}
