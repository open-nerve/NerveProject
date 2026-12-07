package riveradapter

import (
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"testing"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
)

// insertManyCalls is an Inserter that answers InsertManyTx with itself; the deliveries are never inserted one by one.
type insertManyCalls func(context.Context, []river.InsertManyParams) error

func (f insertManyCalls) InsertTx(context.Context, river.JobArgs, *river.InsertOpts) error {
	return errors.New("a delivery inserted alone")
}

func (f insertManyCalls) InsertManyTx(ctx context.Context, params []river.InsertManyParams) error {
	return f(ctx, params)
}

func text(s string) *string       { return &s }
func ref(id uuid.UUID) *uuid.UUID { return &id }

// delivery is the delivery to a webhook of a work item's change by an actor: a scalar's values, a reference's ids and
// a long text's name alone, at a moment with nanoseconds.
func delivery() app.Delivery {
	actor := uuid.NewV7()
	return app.Delivery{ID: uuid.NewV7(), WebhookID: uuid.NewV7(), Event: domain.External{ID: uuid.NewV7(), Type: "issue.updated",
		OccurredAt: time.Date(2026, 11, 17, 9, 30, 0, 123456789, time.UTC), WorkspaceID: uuid.NewV7(), ActorID: &actor,
		Resource: domain.Resource{Kind: domain.KindIssue, ID: uuid.NewV7()}, Changes: []domain.Change{
			{Field: "name", OldValue: text(""), NewValue: text("Fix")}, {Field: "state", OldID: ref(uuid.NewV7()), NewID: ref(uuid.NewV7())},
			{Field: "description"}}}}
}

// payload is the JSON d is carried as (M8 P2c spec §2.8, R4): the delivery's id, the external event's id, type,
// moment, workspace and actor, null for nerve's own write; the resource's kind and id; the changes, a side that is
// none left out; and the webhook's id. No project, no HTML.
func payload(d app.Delivery) map[string]any {
	var actor any
	if d.Event.ActorID != nil {
		actor = d.Event.ActorID.String()
	}
	c := d.Event.Changes
	return map[string]any{"delivery_id": d.ID.String(), "event_id": d.Event.ID.String(), "type": "issue.updated",
		"occurred_at": "2026-11-17T09:30:00.123456789Z", "workspace_id": d.Event.WorkspaceID.String(), "actor_id": actor,
		"resource_kind": "issue", "resource_id": d.Event.Resource.ID.String(), "changes": []any{
			map[string]any{"field": "name", "old_value": "", "new_value": "Fix"},
			map[string]any{"field": "state", "old_id": c[1].OldID.String(), "new_id": c[1].NewID.String()},
			map[string]any{"field": "description"}},
		"webhook_id": d.WebhookID.String()}
}

// The deliveries are enqueued at once, with one InsertManyTx in the caller's context (the publishing transaction, M8
// P2c spec §2.8), a webhook.deliver job each, in their order, each carrying its delivery: in the webhook queue, tried
// as many times as given (Enqueueing.MaxAttempts: once and after each retry delay), at River's default priority, 1,
// for an account's write and the lowest, 4, for nerve's own, an event without an actor (the notifications' precedent),
// so that an auto-archive round's backlog is worked after every account's. The args' own InsertOpts put them in the
// webhook queue, which the registration checks the config gives. None are enqueued with no insert, and the insert's
// failure is the enqueueing's.
func TestDeliveriesAreEnqueuedAtOnce(t *testing.T) {
	ctx := t.Context()
	nerve := delivery()
	nerve.Event.ActorID = nil
	deliveries := []app.Delivery{delivery(), nerve, delivery()}
	failure := errors.New("insert failed")
	calls := 0
	q := NewDeliveries(insertManyCalls(func(got context.Context, params []river.InsertManyParams) error {
		calls++
		if got != ctx || len(params) != len(deliveries) {
			t.Fatalf("context replaced or %d jobs for %d deliveries", len(params), len(deliveries))
		}
		for n, p := range params {
			if p.Args.Kind() != "webhook.deliver" {
				t.Fatalf("job %d kind %s", n, p.Args.Kind())
			}
			want := river.InsertOpts{Queue: "webhook", MaxAttempts: 6, Priority: 1}
			if deliveries[n].Event.ActorID == nil {
				want.Priority = 4
			}
			if p.InsertOpts == nil || !reflect.DeepEqual(*p.InsertOpts, want) {
				t.Fatalf("job %d opts=%+v; want %+v", n, p.InsertOpts, want)
			}
			if own := p.Args.(river.JobArgsWithInsertOpts).InsertOpts(); !reflect.DeepEqual(own, river.InsertOpts{Queue: "webhook"}) {
				t.Fatalf("job %d's args' own opts=%+v; want the webhook queue", n, own)
			}
			raw, err := json.Marshal(p.Args)
			if err != nil {
				t.Fatal(err)
			}
			var got map[string]any
			if err := json.Unmarshal(raw, &got); err != nil {
				t.Fatal(err)
			}
			if want := payload(deliveries[n]); !reflect.DeepEqual(got, want) {
				t.Fatalf("job %d payload=%v\nwant     %v", n, got, want)
			}
			var back DeliverArgs
			if err := json.Unmarshal(raw, &back); err != nil || !reflect.DeepEqual(back, p.Args) {
				t.Fatalf("job %d read back as %+v, %v; want %+v", n, back, err, p.Args)
			}
		}
		return failure
	}), 6)
	if err := q.Enqueue(ctx, deliveries); !errors.Is(err, failure) || calls != 1 {
		t.Fatalf("Enqueue=%v calls=%d; want the inserter's failure once", err, calls)
	}
	for _, none := range [][]app.Delivery{nil, {}} {
		if err := q.Enqueue(ctx, none); err != nil || calls != 1 {
			t.Fatalf("Enqueue of none = %v after %d calls; want no insert", err, calls)
		}
	}
}

// A delivery is tried as many times as the module is given: the config's delays and one (re-106 m2), never River's
// default 25.
func TestADeliveryIsTriedAsOftenAsGiven(t *testing.T) {
	for _, attempts := range []int{1, 3, 11} {
		var got int
		q := NewDeliveries(insertManyCalls(func(_ context.Context, params []river.InsertManyParams) error {
			got = params[0].InsertOpts.MaxAttempts
			return nil
		}), attempts)
		if err := q.Enqueue(t.Context(), []app.Delivery{delivery()}); err != nil || got != attempts {
			t.Errorf("Enqueue with %d attempts: max_attempts %d, %v", attempts, got, err)
		}
	}
}
