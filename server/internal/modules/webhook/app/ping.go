package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Ping makes a test delivery of a webhook (pingWebhook, M8 design 3.7, M8
// P2c spec §2.11, R13).
type Ping struct {
	d       Deps
	pings   Pings
	enabled bool
}

// NewPing returns the use case over d, enqueueing through pings while
// deliveries are on (webhook.delivery_enabled).
func NewPing(d Deps, pings Pings, enabled bool) *Ping {
	return &Ping{d: d, pings: pings, enabled: enabled}
}

// Execute enqueues a test delivery of the webhook id, on or off, through
// its decision and its locks, those of every write of a webhook (Deps.run):
// webhook.not_found for one the caller cannot have, 403 for a role the
// rule refuses, then webhook.delivery_disabled while deliveries are off,
// all before any lock, so that only an admin learns they are. Under its
// workspace's lock and its own, so that none is enqueued for a webhook
// deleted meanwhile, one test delivery: of an event of its own, at the
// moment read after the locks, of the webhook's workspace, the caller its
// actor, of no resource, which Deliver tells by its type (domain.TypePing).
// It writes no webhook, so it takes none over (M8 design 3.6). It answers
// the delivery's id: the caller's receipt, as only the owner's log has its
// row.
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
		d := Delivery{ID: uuid.NewV7(), WebhookID: id, Event: domain.External{ID: uuid.NewV7(), Type: domain.TypePing,
			OccurredAt: u.d.Clock.Now(), WorkspaceID: h.workspaceID, ActorID: &actor.UserID}}
		if err := u.pings.Enqueue(ctx, d); err != nil {
			return err
		}
		delivery = d.ID
		return nil
	})
	if err != nil {
		return uuid.UUID{}, err
	}
	return delivery, nil
}
