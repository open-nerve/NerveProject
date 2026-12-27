package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Ping makes a test delivery of a webhook (pingWebhook, M8 design 3.7, M8 P2c spec §2.11, R13, M8 P2d spec §2.8, R10).
type Ping struct {
	d          Deps
	chains     PingChains
	drains     Drains
	enabled    bool
	runtimeNow func() time.Time
}

// NewPing returns the use case over d, putting the test delivery at the head of its webhook's chain (chains), whose
// drain it enqueues (drains), while deliveries are on (webhook.delivery_enabled), on the runtime clock runtimeNow.
func NewPing(d Deps, chains PingChains, drains Drains, enabled bool, runtimeNow func() time.Time) *Ping {
	return &Ping{d: d, chains: chains, drains: drains, enabled: enabled, runtimeNow: runtimeNow}
}

// Execute makes a test delivery of the webhook id, on or off, through its decision and its locks, those of every write
// of a webhook (Deps.run): webhook.not_found for one the caller cannot have, 403 for a role the rule refuses, then
// webhook.delivery_disabled while deliveries are off, all before any lock, so that only an admin learns they are. Under
// its workspace's lock and its own, so that none is made for a webhook deleted meanwhile, and in this order, the
// row before its chain starts, as a write's: it inserts one test delivery at the head of the webhook's chain, of an event of its own, at
// the business moment read after the locks, of the webhook's workspace, the caller its actor, of no resource, which the
// drain tells by its type (domain.TypePing), due at the runtime moment; then starts the webhook's chain unless it has
// one, and enqueues the drain of the chain it started. It writes no webhook, so it takes none over (M8 design 3.6). It
// answers the delivery's id, the caller's receipt, as only the owner's log has its row: with a test delivery of the
// webhook still pending, that one's, into which this one is coalesced, its actor the first caller (R10).
func (u *Ping) Execute(ctx context.Context, id uuid.UUID) (uuid.UUID, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return uuid.UUID{}, err
	}
	var refusal error
	if !u.enabled {
		refusal = domain.ErrDeliveryDisabled
	}
	var delivery uuid.UUID
	err = u.d.run(ctx, actor, write{named: named{id: &id}, refusal: refusal}, func(ctx context.Context, h held) error {
		event := domain.External{ID: u.d.NewID(), Type: domain.TypePing, OccurredAt: u.d.Clock.Now(), WorkspaceID: h.workspaceID, ActorID: &actor.UserID}
		now := u.runtimeNow()
		pending, err := u.chains.EnqueuePing(ctx, PendingDelivery{ID: u.d.NewID(), WebhookID: id, Event: event, Due: now})
		if err != nil {
			return err
		}
		started, err := u.chains.StartChains(ctx, []uuid.UUID{id}, now)
		if err != nil {
			return err
		}
		if err := u.drains.Enqueue(ctx, started); err != nil {
			return err
		}
		delivery = pending
		return nil
	})
	if err != nil {
		return uuid.UUID{}, err
	}
	return delivery, nil
}
