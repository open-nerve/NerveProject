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
	"github.com/riverqueue/river/rivertype"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
)

// insertCalls is an Inserter that answers InsertTx with itself; a test delivery is never inserted in a batch.
type insertCalls func(context.Context, river.JobArgs, *river.InsertOpts) error

func (f insertCalls) InsertTx(ctx context.Context, args river.JobArgs, opts *river.InsertOpts) error {
	return f(ctx, args, opts)
}

func (f insertCalls) InsertManyTx(context.Context, []river.InsertManyParams) error {
	return errors.New("a test delivery inserted in a batch")
}

// pingDelivery is an account's test delivery of a webhook (M8 P2c spec §2.11): of no resource and no changes, at a
// moment with nanoseconds.
func pingDelivery() app.Delivery {
	requester := uuid.NewV7()
	return app.Delivery{ID: uuid.NewV7(), WebhookID: uuid.NewV7(), Event: domain.External{ID: uuid.NewV7(), Type: domain.TypePing,
		OccurredAt: time.Date(2026, 11, 17, 9, 30, 0, 123456789, time.UTC), WorkspaceID: uuid.NewV7(), ActorID: &requester}}
}

// A test delivery is one webhook.ping job (M8 design 3.7, M8 P2c spec §2.11), inserted alone in the transaction the
// context carries, in the webhook queue, tried once: River retries none. It carries the delivery's id, the event's id,
// moment, workspace and requester, and the webhook's, which River stores as JSON and reads back as they were. The
// insert's failure is the enqueueing's, and a test delivery without its requester is an error, inserted not at all.
func TestATestDeliveryIsOnePingJobTriedOnce(t *testing.T) {
	ctx, d := t.Context(), pingDelivery()
	failure := errors.New("insert failed")
	calls := 0
	pings := NewPings(insertCalls(func(got context.Context, args river.JobArgs, opts *river.InsertOpts) error {
		calls++
		if got != ctx || args.Kind() != "webhook.ping" || opts == nil || !reflect.DeepEqual(*opts, river.InsertOpts{Queue: "webhook", MaxAttempts: 1}) {
			t.Fatalf("inserted %s with %+v; want webhook.ping in the webhook queue, tried once, in the caller's context", args.Kind(), opts)
		}
		raw, err := json.Marshal(args)
		if err != nil {
			t.Fatal(err)
		}
		var payload map[string]any
		if err := json.Unmarshal(raw, &payload); err != nil {
			t.Fatal(err)
		}
		want := map[string]any{"delivery_id": d.ID.String(), "event_id": d.Event.ID.String(), "occurred_at": "2026-11-17T09:30:00.123456789Z",
			"workspace_id": d.Event.WorkspaceID.String(), "actor_id": d.Event.ActorID.String(), "webhook_id": d.WebhookID.String()}
		var back PingArgs
		if !reflect.DeepEqual(payload, want) || json.Unmarshal(raw, &back) != nil || !reflect.DeepEqual(back.delivery(), d) {
			t.Fatalf("payload %v, read back as %+v\nwant %v and the delivery %+v", payload, back.delivery(), want, d)
		}
		return failure
	}))
	if err := pings.Enqueue(ctx, d); !errors.Is(err, failure) || calls != 1 {
		t.Fatalf("Enqueue = %v after %d inserts; want the insert's failure once", err, calls)
	}
	d.Event.ActorID = nil
	if err := pings.Enqueue(ctx, d); err == nil || calls != 1 {
		t.Fatalf("Enqueue of one without its requester = %v after %d inserts; want an error and no insert", err, calls)
	}
}

// pingJob is River's job of the test delivery d at its first and only attempt, its arguments as River reads them back.
func pingJob(t *testing.T, d app.Delivery, metadata string) *river.Job[PingArgs] {
	t.Helper()
	raw, err := json.Marshal(pingArgs(d))
	if err != nil {
		t.Fatal(err)
	}
	var args PingArgs
	if err := json.Unmarshal(raw, &args); err != nil {
		t.Fatal(err)
	}
	return &river.Job[PingArgs]{JobRow: &rivertype.JobRow{ID: 1, Kind: PingKind, Attempt: 1, MaxAttempts: 1, Metadata: []byte(metadata)}, Args: args}
}

// A webhook.ping job is the one attempt of the test delivery it carries, made as a delivery's (M8 P2c spec §2.11, R13):
// the delivery read back whole, its type the test delivery's, the job row's attempt and attempts; the outcomes are
// River's answers as a delivery's are, a Later snoozed by its snoozes, a Stop cancelled, a Retry its error; within an
// attempt's 30 s.
func TestAPingJobIsAnAttemptOfItsTestDelivery(t *testing.T) {
	d, uc := pingDelivery(), &attempts{}
	if err := NewPingWorker(uc).Work(t.Context(), pingJob(t, d, `{}`)); err != nil {
		t.Fatal(err)
	}
	if want := []app.Attempt{{Delivery: d, Number: 1, MaxAttempts: 1}}; !reflect.DeepEqual(uc.got, want) {
		t.Fatalf("attempts %+v; want %+v", uc.got, want)
	}
	failed := errors.New("answered 500")
	var cancel *river.JobCancelError
	var snooze *river.JobSnoozeError
	if got := NewPingWorker(&attempts{outcome: app.Retry, err: failed}).Work(t.Context(), pingJob(t, d, `{}`)); got != failed {
		t.Errorf("a retry = %v; want the attempt's error itself", got)
	}
	if got := NewPingWorker(&attempts{outcome: app.Stop, err: failed}).Work(t.Context(), pingJob(t, d, `{}`)); !errors.As(got, &cancel) ||
		!errors.Is(got, failed) {
		t.Errorf("a stop = %v (%T); want River's cancel of the attempt's error", got, got)
	}
	got := NewPingWorker(&attempts{outcome: app.Later}).Work(t.Context(), pingJob(t, d, `{"snoozes":2}`))
	if !errors.As(got, &snooze) {
		t.Fatalf("a later = %v (%T); want River's snooze", got, got)
	}
	within(t, "the snooze of the third try", snooze.Duration, 12*time.Second, 12*time.Second*6/5)
	if got := NewPingWorker(uc).Timeout(pingJob(t, d, `{}`)); got != 30*time.Second {
		t.Errorf("Timeout = %s; want 30s", got)
	}
}
