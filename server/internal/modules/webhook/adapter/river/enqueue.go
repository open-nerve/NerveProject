package riveradapter

import (
	"context"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
)

// nervePriority is the River priority of a delivery of nerve's own write,
// an event without an actor (an auto-archive round's, many at once): the
// lowest, 4, so that such a backlog is worked behind every account's
// deliveries in the webhook queue, which have River's default, 1 (M8
// design 3.3; the notifications' fan-outs, M7 P1b spec 2.9).
const nervePriority = 4

// Deliveries adapt the subscriber's enqueueing to one transactional River
// insert of all its jobs (app.Deliveries, M8 P2c spec §2.8): River's
// InsertManyFastTx, through the Inserter, in the publishing transaction.
type Deliveries struct {
	inserter    Inserter
	maxAttempts int
}

// NewDeliveries enqueues through i, each delivery tried maxAttempts times:
// once, and once after each of webhook.retry_delays (re-106 m2).
func NewDeliveries(i Inserter, maxAttempts int) *Deliveries {
	return &Deliveries{inserter: i, maxAttempts: maxAttempts}
}

// Enqueue inserts a webhook.deliver job for each delivery, in their order,
// at once, in the webhook queue, each tried maxAttempts times, at
// nervePriority when its event has no actor, else at River's default;
// none for none, which River's batch insert would refuse.
func (d *Deliveries) Enqueue(ctx context.Context, deliveries []app.Delivery) error {
	if len(deliveries) == 0 {
		return nil
	}
	params := make([]river.InsertManyParams, len(deliveries))
	for n, x := range deliveries {
		args := deliverArgs(x)
		opts := args.InsertOpts()
		opts.MaxAttempts = d.maxAttempts
		opts.Priority = river.PriorityDefault
		if args.ActorID == nil {
			opts.Priority = nervePriority
		}
		params[n] = river.InsertManyParams{Args: args, InsertOpts: &opts}
	}
	return d.inserter.InsertManyTx(ctx, params)
}
