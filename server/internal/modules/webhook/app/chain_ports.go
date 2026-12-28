package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
)

// A webhook's pending deliveries wait in its chain (M8 design 3.3, M8 P2d spec §2.4, §2.5, R2): a webhook with a pending
// row either has a chain, its token chain_id, which one webhook.drain job carries, or none and a wake_at no later than
// its earliest row's moment. Each use case that keeps the chains has a port of its own, of what it may do to them: the
// subscriber of the deliveries, a test delivery, the relink and the drain. Each method runs in the transaction ctx
// carries, or on the pool; EndIfIdle in one only. Every moment is the caller's, the runtime clock's (R13); EndIfIdle's
// is the clock, which it reads itself.

// ChainStarter starts the chains of the webhooks whose rows its caller has just inserted.
type ChainStarter interface {
	// StartChains opens a chain, a new token and its beat at now, for each of webhookIDs that has none, locking them
	// FOR NO KEY UPDATE in id order (R17), and answers those it opened: one another transaction opens meanwhile is
	// waited for, then left out (R2).
	StartChains(ctx context.Context, webhookIDs []uuid.UUID, now time.Time) ([]Chain, error)
}

// DeliveryChains are the chains as a write's deliveries are enqueued on them.
type DeliveryChains interface {
	ChainStarter
	// InsertDeliveries inserts ds, none of them a test delivery, in one statement: never tried, no step error, each
	// first due at its Due. Its foreign key's check holds each webhook's row FOR KEY SHARE until the transaction ends,
	// which EndIfIdle's fence waits for (R2): so a write inserts its rows before it starts their chains.
	InsertDeliveries(ctx context.Context, ds []PendingDelivery) error
}

// PingChains are the chains as a test delivery is put at the head of one.
type PingChains interface {
	ChainStarter
	// EnqueuePing inserts d, a test delivery, at the head of its webhook's chain and answers its id; while one is
	// pending, that one's id, d left out (R10).
	EnqueuePing(ctx context.Context, d PendingDelivery) (uuid.UUID, error)
}

// RelinkChains are the chains as the relink finds those without a live job.
type RelinkChains interface {
	// WakeChains opens a chain, as StartChains, for at most batch of the webhooks without one whose wake_at is by now,
	// the earliest first, passing over a webhook another transaction holds (R11).
	WakeChains(ctx context.Context, now time.Time, batch int) ([]Chain, error)
	// ReclaimChains gives at most batch of the chains whose beat is before cutoff a new token and a beat at now, the
	// oldest beat first, passing over a webhook another transaction holds: the old token then holds nothing (R12).
	ReclaimChains(ctx context.Context, now, cutoff time.Time, batch int) ([]Chain, error)
	// DropDeliveries deletes at most batch of all the pending rows, passing over those another transaction holds,
	// and answers how many: deliveries are off (R11).
	DropDeliveries(ctx context.Context, batch int) (int, error)
}

// DrainedChain is a chain as the job that drains it goes through its rows.
type DrainedChain interface {
	// Beat records the chain's check-in at now while chainID is the webhook's token; held is false otherwise (R12).
	Beat(ctx context.Context, webhookID, chainID uuid.UUID, now time.Time) (held bool, err error)
	// HoldsChain tells, without a lock, whether chainID is the webhook's token (R12).
	HoldsChain(ctx context.Context, webhookID, chainID uuid.UUID) (bool, error)
	// Head reads the chain's head while chainID is the webhook's token, else HeadStale: its pending test delivery,
	// else the row due by now earliest, then by id (R4), else HeadNone. Two probes of the head index, each by its own
	// condition.
	Head(ctx context.Context, webhookID, chainID uuid.UUID, now time.Time) (HeadRow, HeadState, error)
	// Finish deletes the row id: delivered, given up or ended. It is called after the log row of its transaction, if any.
	Finish(ctx context.Context, id uuid.UUID) error
	// Reschedule counts an attempt of the row id and makes it due at at.
	Reschedule(ctx context.Context, id uuid.UUID, at time.Time) error
	// RecordStepError counts an error of a step on the row id, which is no attempt, makes it due at at and answers
	// how many it has had; 0 for a row that is gone (R12).
	RecordStepError(ctx context.Context, id uuid.UUID, at time.Time) (stepErrors int, err error)
	// EndDeliveries deletes at most batch of the webhook's rows, its pending test delivery only when withPing, and
	// answers how many (R8).
	EndDeliveries(ctx context.Context, webhookID uuid.UUID, withPing bool, batch int) (int, error)
	// EndIfIdle ends the chain chainID of the webhook unless something is due, in the transaction ctx must carry (R2):
	// it locks the webhook's row FOR UPDATE, so it waits for every write that inserted a row of it, or holds it, and
	// has not committed; then it reads now, the runtime clock, once it holds the lock, so that a row such a write made
	// due at its own moment is due by it when the writer's moment and now come from one clock that never goes back, a
	// single process's; with more processes, a row made due within the δ by which this process's clock is behind the
	// writer's is not yet due by it: the chain ends and the row waits for a relink, nothing lost or sent twice; then,
	// in a statement after, more tells whether a test delivery or a row due by that moment is there, which keeps the
	// chain; else it clears the chain and its beat and sets wake_at to the earliest row's moment, none without a row.
	// stale: chainID is not the token, or the webhook's row is gone; it writes nothing (R12).
	EndIfIdle(ctx context.Context, webhookID, chainID uuid.UUID, now func() time.Time) (more, stale bool, err error)
}

// ChainsAtCommit starts the chains a write transaction's publications need once, just before it commits (M8 P2d spec
// R17): after every other lock the transaction takes, the webhooks' in id order, so that two writes that start chains
// wait for each other in one order, whatever they published and when.
type ChainsAtCommit interface {
	// StartAtCommit adds webhookIDs to the set of the write transaction ctx carries; its first call in the transaction
	// registers start, which runs once in it, just before it commits, over the set, sorted by id. start's error rolls
	// the transaction back; a transaction that rolls back runs none. Outside a write transaction it is an error.
	StartAtCommit(ctx context.Context, webhookIDs []uuid.UUID, start func(ctx context.Context, webhookIDs []uuid.UUID) error) error
}

// Drains enqueue the jobs that drain the chains (M8 P2d spec §2.6, R2): one webhook.drain each, carrying its chain's
// token, in the transaction ctx carries, the one that opened them; none for none.
type Drains interface {
	Enqueue(ctx context.Context, chains []Chain) error
}

// PendingDelivery is a delivery as it waits in its webhook's chain (M8 design 3.3, M8 P2d spec §2.4): its own id,
// which each attempt of it shares (X-Nerve-Delivery); its webhook's; the external event, of which the row keeps the
// facts but the workspace, the chain's job's; and when it is first due, on the runtime clock (R13).
type PendingDelivery struct {
	ID, WebhookID uuid.UUID
	Event         domain.External
	Due           time.Time
}

// Chain is a chain StartChains, WakeChains or ReclaimChains opened (M8 P2d spec R2, R12): its webhook, the webhook's
// workspace and its token, which the job that drains it carries.
type Chain struct {
	WebhookID, WorkspaceID, ChainID uuid.UUID
}

// HeadState is what Head found.
type HeadState int

// The three states of a chain's head (M8 P2d spec §2.5).
const (
	// HeadFound: the head row.
	HeadFound HeadState = iota + 1
	// HeadNone: no test delivery and no row due; the chain may end.
	HeadNone
	// HeadStale: the token is not the webhook's; its job does nothing more (R12).
	HeadStale
)

// HeadRow is a chain's head as Head reads it (M8 P2d spec §2.4, §2.7): the delivery's id; whether it is a test
// delivery; its external event's id, type, moment, actor, nil for nerve's own write, and resource, none for a test
// delivery; its changes as the row keeps them, JSON, which the drain reads back, a row that does not read ending
// (R12); the attempts made of it; and the errors of steps recorded on it, from which the next one's backoff counts
// (R12).
type HeadRow struct {
	ID         uuid.UUID
	Ping       bool
	EventID    uuid.UUID
	EventType  string
	OccurredAt time.Time
	ActorID    *uuid.UUID
	Resource   domain.Resource
	Changes    []byte
	Attempts   int
	Errors     int
}

// DrainStore is what a step of a chain reads and writes (M8 P2d spec §2.7): its webhook and the log, as a delivery's
// attempt does, and the chain.
type DrainStore interface {
	DeliveryStore
	DrainedChain
}

// WorkspaceSlots are the chains in flight in this process, in two layers (M8 P2d spec §2.7 step 3, R5): at most c a
// workspace, c the webhook queue's workers less one, at least one; and the slow chains, those whose webhook had an
// attempt of a second or more within the last SlowHold, at most W − 1 in all and c − 1 a workspace, each at least
// one. A slot refused is no attempt.
type WorkspaceSlots interface {
	// Take takes a slot for the chain of the webhook webhookID, of the workspace workspaceID, or answers why not,
	// with no release. release gives it back, once; the caller defers it, so that an error, a timeout or a panic
	// gives it back too, telling whether the slice ended on a slow attempt: false, after none or only fast ones,
	// leaves the webhook's mark as it is.
	Take(workspaceID, webhookID uuid.UUID) (release func(slow bool), refusal Refusal)
}

// Refusal is why WorkspaceSlots took no slot.
type Refusal int

// The refusals of a slot (M8 P2d spec R5).
const (
	// NotRefused: the slot is taken.
	NotRefused Refusal = iota
	// RefusedWorkspace: the workspace's chains in flight are at its cap.
	RefusedWorkspace
	// RefusedSlow: the webhook is slow, and the slow chains in flight, the instance's or the workspace's, are at
	// their cap.
	RefusedSlow
)
