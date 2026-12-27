package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// NewEnqueueDeliveries inserts, within a write's transaction, the deliveries of its publication and starts their
// webhooks' chains just before the transaction commits (M8 design 3.3, M8 P2d spec §2.8, R2, R17): it takes the
// publication's events of the internal types the catalog maps at once and maps them to their external events
// (domain.Externals, which merges a work item's issue.updated); none, it does nothing. Otherwise it reads each
// workspace's webhooks that are on once, by their partial index and without a lock, whatever the number of its events,
// and makes a pending row of each external event to each of them that takes its kind, its id a new one of newID, first
// due at runtimeNow's moment (R13). Then, in the write's context, it adds their webhooks to the transaction's chains to
// start at its commit (atCommit), first, as that alone fails outside a transaction, where the rows would stay with
// nothing to deliver them; and it inserts the rows, in one statement, whose foreign key's check holds each webhook's
// row FOR KEY SHARE until the write commits. At the commit, once for all the transaction's publications, it starts the
// chain of each of them that has none, in id order, on the runtime clock, and enqueues the drain of each chain it
// started, and of no other. So the rows are there before their chain starts, which the chain's fence needs; and a write
// that published more than once takes the webhooks' locks once, last, in one order, and never holds one while it waits
// for another lock, or two such writes could each wait for the other. Every row's drain has the default priority (R6). With the master switch off
// (enabled false, webhook.delivery_enabled) it does nothing at all. An error fails the write, as any subscriber's does,
// which rolls back its rows, its chains and their drains: an event the catalog cannot read, a field without a rule
// among them, so a new field is given its rule before it is delivered.
func NewEnqueueDeliveries(hooks ActiveHooks, chains DeliveryChains, atCommit ChainsAtCommit, drains Drains, enabled bool, newID func() uuid.UUID,
	runtimeNow func() time.Time) shared.EventSubscriber {
	start := func(ctx context.Context, webhookIDs []uuid.UUID) error {
		started, err := chains.StartChains(ctx, webhookIDs, runtimeNow())
		if err != nil {
			return err
		}
		return drains.Enqueue(ctx, started)
	}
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
		if err := atCommit.StartAtCommit(ctx, webhookIDs, start); err != nil {
			return err
		}
		return chains.InsertDeliveries(ctx, rows)
	}}
}
