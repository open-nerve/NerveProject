package riveradapter

import (
	"context"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
)

// DrainKind identifies the job that drains a webhook's chain of pending deliveries (M8 design 3.3, M8 P2d spec §2.6).
const DrainKind = "webhook.drain"

// Queue is the queue the drains work in, its workers jobs.webhook_workers (M8 design 3.3): a slow receiver takes them
// alone, not the default queue's notifications and deletions.
const Queue = "webhook"

// DrainArgs are a chain as its job carries it (M8 P2d spec §2.6, R2, R12): the webhook's id; its workspace's, whose
// places in flight its steps take; and the chain's token, which every step checks, a job whose token is no longer the
// webhook's doing nothing more.
type DrainArgs struct {
	WebhookID   uuid.UUID `json:"webhook_id"`
	WorkspaceID uuid.UUID `json:"workspace_id"`
	ChainID     uuid.UUID `json:"chain_id"`
}

func (DrainArgs) Kind() string { return DrainKind }

// InsertOpts put the drains in the webhook queue, which the jobs' registration checks the config gives, at River's
// default priority and attempts, 25 (R6, R12): a job that errs that often is discarded, and the lease brings its chain
// back.
func (DrainArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: Queue}
}

// Drains adapt the drains' enqueueing to one transactional River insert of all their jobs (app.Drains, M8 P2d spec
// §2.6): River's InsertManyFastTx, through the Inserter, in the transaction that opened the chains.
type Drains struct{ inserter Inserter }

var _ app.Drains = (*Drains)(nil)

// NewDrains enqueues through i.
func NewDrains(i Inserter) *Drains {
	i.Enqueues(DrainArgs{})
	return &Drains{inserter: i}
}

// Enqueue inserts a webhook.drain job for each of chains, in their order, at once, each with its args' own options;
// none for none, which River's batch insert would refuse.
func (d *Drains) Enqueue(ctx context.Context, chains []app.Chain) error {
	if len(chains) == 0 {
		return nil
	}
	params := make([]river.InsertManyParams, len(chains))
	for n, c := range chains {
		params[n] = river.InsertManyParams{Args: DrainArgs{WebhookID: c.WebhookID, WorkspaceID: c.WorkspaceID, ChainID: c.ChainID}}
	}
	return d.inserter.InsertManyTx(ctx, params)
}
