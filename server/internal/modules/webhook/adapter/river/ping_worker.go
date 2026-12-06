package riveradapter

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
)

// PingKind identifies the attempt of a test delivery (M8 design 3.7, M8 P2c
// spec §2.11).
const PingKind = "webhook.ping"

// PingArgs are a test delivery as pingWebhook enqueues it (app.Delivery):
// its own id; its event's id, moment, workspace and requester, who always
// is one; and the webhook's. No resource and no changes: its data is the
// webhook's id (domain.PingData).
type PingArgs struct {
	DeliveryID  uuid.UUID `json:"delivery_id"`
	EventID     uuid.UUID `json:"event_id"`
	OccurredAt  time.Time `json:"occurred_at"`
	WorkspaceID uuid.UUID `json:"workspace_id"`
	ActorID     uuid.UUID `json:"actor_id"`
	WebhookID   uuid.UUID `json:"webhook_id"`
}

func (PingArgs) Kind() string { return PingKind }

// InsertOpts put a test delivery in the webhook queue, tried once: River
// retries none (M8 design 3.7).
func (PingArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: Queue, MaxAttempts: 1}
}

// pingArgs are the arguments of the test delivery d; its requester must be
// given.
func pingArgs(d app.Delivery) PingArgs {
	return PingArgs{DeliveryID: d.ID, EventID: d.Event.ID, OccurredAt: d.Event.OccurredAt, WorkspaceID: d.Event.WorkspaceID,
		ActorID: *d.Event.ActorID, WebhookID: d.WebhookID}
}

// delivery is the test delivery a carries, as pingWebhook enqueued it.
func (a PingArgs) delivery() app.Delivery {
	return app.Delivery{ID: a.DeliveryID, WebhookID: a.WebhookID, Event: domain.External{ID: a.EventID, Type: domain.TypePing,
		OccurredAt: a.OccurredAt, WorkspaceID: a.WorkspaceID, ActorID: &a.ActorID}}
}

// errNoRequester is a test delivery without the account that asked for it.
var errNoRequester = errors.New("a test delivery without its requester")

// Pings adapt a test delivery's enqueueing to one transactional River
// insert (app.Pings, M8 P2c spec §2.11): River's InsertTx, through the
// Inserter, in pingWebhook's transaction.
type Pings struct{ inserter Inserter }

var _ app.Pings = (*Pings)(nil)

// NewPings enqueues through i.
func NewPings(i Inserter) *Pings { return &Pings{inserter: i} }

// Enqueue inserts the webhook.ping job of the test delivery d, in the
// webhook queue, tried once. One without its requester is an error.
func (p *Pings) Enqueue(ctx context.Context, d app.Delivery) error {
	if d.Event.ActorID == nil {
		return errNoRequester
	}
	args := pingArgs(d)
	opts := args.InsertOpts()
	return p.inserter.InsertTx(ctx, args, &opts)
}

// PingWorker makes the one attempt of the test delivery its job carries as
// a delivery's (M8 P2c spec §2.11, R13): the same use case, which tells a
// test delivery by its type, and the same answers to River, a
// DeliverWorker's. It takes the same places in flight, and snoozes the
// same way when they are taken.
type PingWorker struct {
	river.WorkerDefaults[PingArgs]
	deliver *DeliverWorker
}

// NewPingWorker makes the attempts with uc. A test delivery is not retried,
// so its worker has no retry delays.
func NewPingWorker(uc DeliverUseCase) *PingWorker {
	return &PingWorker{deliver: NewDeliverWorker(uc, nil)}
}

func (w *PingWorker) Work(ctx context.Context, job *river.Job[PingArgs]) error {
	return w.deliver.Work(ctx, &river.Job[DeliverArgs]{JobRow: job.JobRow, Args: deliverArgs(job.Args.delivery())})
}

func (w *PingWorker) Timeout(*river.Job[PingArgs]) time.Duration {
	return deliverTimeout
}

// PingJob declares the worker of the test deliveries' attempts.
func PingJob(uc DeliverUseCase) jobs.Job {
	return jobs.Job{Worker: jobs.Register(NewPingWorker(uc))}
}
