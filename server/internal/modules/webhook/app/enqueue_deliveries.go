package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// NewEnqueueDeliveries enqueues, within a write's transaction, the
// deliveries of its publication (M8 design 3.3, M8 P2c spec §2.8): it takes
// the publication's events of the 30 internal types the catalog maps at
// once and maps them to their external events (domain.Externals, which
// merges a work item's issue.updated); none, it does nothing. Otherwise it
// reads each workspace's webhooks that are on once, by their partial index,
// whatever the number of its events, and enqueues at once a delivery of
// each external event to each of them that takes its kind, its id a new one
// of newID. With the master switch off (enabled false, webhook.
// delivery_enabled) it does nothing at all. An error fails the write, as
// any subscriber's does, which rolls back what it enqueued: an event the
// catalog cannot read, a field without a rule among them, so a new field is
// given its rule before it is delivered.
func NewEnqueueDeliveries(hooks ActiveHooks, deliveries Deliveries, enabled bool, newID func() uuid.UUID) shared.EventSubscriber {
	return shared.EventSubscriber{Name: "webhook_enqueue_deliveries", Types: domain.InternalTypes(), HandleAll: func(ctx context.Context, events []shared.Event) error {
		if !enabled {
			return nil
		}
		externals, err := domain.Externals(events, newID)
		if err != nil {
			return err
		}
		var out []Delivery
		on := map[uuid.UUID][]domain.Webhook{} // each workspace's webhooks that are on, read once
		for _, x := range externals {
			hooksOn, read := on[x.WorkspaceID]
			if !read {
				if hooksOn, err = hooks.ActiveHooks(ctx, x.WorkspaceID); err != nil {
					return err
				}
				on[x.WorkspaceID] = hooksOn
			}
			for _, w := range hooksOn {
				if w.Subscribes(x.Resource.Kind) {
					out = append(out, Delivery{ID: newID(), WebhookID: w.ID, Event: x})
				}
			}
		}
		if len(out) == 0 {
			return nil
		}
		return deliveries.Enqueue(ctx, out)
	}}
}
