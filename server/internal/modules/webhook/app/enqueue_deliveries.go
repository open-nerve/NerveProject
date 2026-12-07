package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// NewEnqueueDeliveries inserts, within a write's transaction, the deliveries of its publication and starts their
// webhooks' chains (M8 design 3.3, M8 P2d spec §2.8, R2): it takes the publication's events of the 30 internal types
// the catalog maps at once and maps them to their external events (domain.Externals, which merges a work item's
// issue.updated); none, it does nothing. Otherwise it reads each workspace's webhooks that are on once, by their
// partial index and without a lock, whatever the number of its events, and makes a pending row of each external event
// to each of them that takes its kind, its id a new one of newID, first due at runtimeNow's moment (R13). Then, in the
// write's context and in this order, which the chain's fence needs (re-107 I6): it inserts the rows, in one statement,
// whose foreign key's check holds each webhook's row until the write commits; starts the chain of each of their
// webhooks that has none; and enqueues the drain of each chain it started, and of no other. Every row's drain has the
// default priority (R6). With the master switch off (enabled false, webhook.delivery_enabled) it does nothing at all.
// An error fails the write, as any subscriber's does, which rolls back its rows, its chains and their drains: an
// event the catalog cannot read, a field without a rule among them, so a new field is given its rule before it is
// delivered.
func NewEnqueueDeliveries(hooks ActiveHooks, chains Chains, drains Drains, enabled bool, newID func() uuid.UUID,
	runtimeNow func() time.Time) shared.EventSubscriber {
	return shared.EventSubscriber{Name: "webhook_enqueue_deliveries", Types: domain.InternalTypes(), HandleAll: func(ctx context.Context, events []shared.Event) error {
		if !enabled {
			return nil
		}
		externals, err := domain.Externals(events, newID)
		if err != nil {
			return err
		}
		var rows []PendingDelivery
		var webhookIDs []uuid.UUID
		on, taken := map[uuid.UUID][]domain.Webhook{}, map[uuid.UUID]bool{} // each workspace's webhooks that are on, read once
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
					rows = append(rows, PendingDelivery{ID: newID(), WebhookID: w.ID, Event: x})
					if !taken[w.ID] {
						taken[w.ID], webhookIDs = true, append(webhookIDs, w.ID)
					}
				}
			}
		}
		if len(rows) == 0 {
			return nil
		}
		now := runtimeNow()
		for i := range rows {
			rows[i].Due = now
		}
		if err := chains.InsertDeliveries(ctx, rows); err != nil {
			return err
		}
		started, err := chains.StartChains(ctx, webhookIDs, now)
		if err != nil {
			return err
		}
		return drains.Enqueue(ctx, started)
	}}
}
