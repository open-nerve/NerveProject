package riveradapter

import (
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
)

// DeliverKind identifies an attempt of a delivery (M8 design 3.3, 6.2).
const DeliverKind = "webhook.deliver"

// Queue is the queue the module's jobs work in, its workers
// jobs.webhook_workers (M8 design 3.3): a slow receiver takes them alone,
// not the default queue's notifications and deletions.
const Queue = "webhook"

// DeliverArgs are a delivery as the subscriber enqueues it (M8 P2c spec
// §2.8, app.Delivery): its own id; the external event's id, type, moment,
// workspace and actor, nil for nerve's own write; the resource's kind and
// id, which each attempt renders anew; the changes, without HTML (the
// rules give a long text's name alone, M8 design 3.3); and the webhook's.
// No project: a relation's other end may be in another project, and the
// renderer reads the resource's (R4).
type DeliverArgs struct {
	DeliveryID   uuid.UUID       `json:"delivery_id"`
	EventID      uuid.UUID       `json:"event_id"`
	Type         string          `json:"type"`
	OccurredAt   time.Time       `json:"occurred_at"`
	WorkspaceID  uuid.UUID       `json:"workspace_id"`
	ActorID      *uuid.UUID      `json:"actor_id"`
	ResourceKind domain.Kind     `json:"resource_kind"`
	ResourceID   uuid.UUID       `json:"resource_id"`
	Changes      []domain.Change `json:"changes"`
	WebhookID    uuid.UUID       `json:"webhook_id"`
}

func (DeliverArgs) Kind() string { return DeliverKind }

// InsertOpts put the deliveries in the webhook queue, which the jobs'
// registration checks the config gives (M8 P2c spec R22); Enqueue gives
// each its attempts and priority.
func (DeliverArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: Queue}
}

// deliverArgs are the arguments of the delivery d.
func deliverArgs(d app.Delivery) DeliverArgs {
	x := d.Event
	return DeliverArgs{DeliveryID: d.ID, EventID: x.ID, Type: x.Type, OccurredAt: x.OccurredAt, WorkspaceID: x.WorkspaceID, ActorID: x.ActorID,
		ResourceKind: x.Resource.Kind, ResourceID: x.Resource.ID, Changes: x.Changes, WebhookID: d.WebhookID}
}
