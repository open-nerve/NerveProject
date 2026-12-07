package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock/clocktest"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// testEnqueueing is the app's enqueueing of the deliveries under testConfig, as app_ports.go gives it: on, each
// delivery tried once and after each of the test profile's five retry delays.
func testEnqueueing(t *testing.T) webhook.Enqueueing {
	t.Helper()
	c := testConfig(t, "", false).Webhook
	return webhook.Enqueueing{Enabled: c.DeliveryEnabled, MaxAttempts: webhook.MaxAttempts(c.RetryDelays)}
}

// deliverJob is a webhook.deliver job as river_job holds it: its arguments, decoded, and its queue, priority and
// attempts.
type deliverJob struct {
	Args        map[string]any
	Raw         string
	Queue       string
	Priority    int
	MaxAttempts int
}

// deliverJobs are the webhook.deliver jobs in river_job, by id. The app's worker attempts them meanwhile (M8 P2c spec
// §2.10): sent to a port of 127.0.0.1 nothing answers, an attempt fails and is retried, which changes neither a job's
// arguments, its queue, its priority nor its max attempts, and keeps its row.
func deliverJobs(t *testing.T, w issueWorld) []deliverJob {
	t.Helper()
	rows, err := w.pool.Query(pgtest.Soon(t), `SELECT args::text, queue, priority, max_attempts FROM river_job WHERE kind = 'webhook.deliver'
		ORDER BY id`)
	if err != nil {
		t.Fatal(err)
	}
	got, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (deliverJob, error) {
		var j deliverJob
		if err := row.Scan(&j.Raw, &j.Queue, &j.Priority, &j.MaxAttempts); err != nil {
			return j, err
		}
		return j, json.Unmarshal([]byte(j.Raw), &j.Args)
	})
	if err != nil {
		t.Fatal(err)
	}
	return got
}

// appPublisher is the app's dispatcher over the world's pool, its subscribers as newApp registers them
// (eventSubscribers, testEnqueueing), followed by after.
func appPublisher(t *testing.T, w issueWorld, after ...shared.EventSubscriber) shared.EventBatchPublisher {
	t.Helper()
	client, err := jobs.NewInserter(w.pool)
	if err != nil {
		t.Fatal(err)
	}
	subscribers := eventSubscribers(issue.Provide(w.pool, protectedAssetReferences()), asset.Provide(w.pool), notification.Provide(w.pool),
		navigation.Provide(w.pool), webhook.Provide(w.pool), jobInserter{client: client}, testEnqueueing(t))
	d, err := newDispatcher(eventTypes(), append(subscribers, after...))
	if err != nil {
		t.Fatal(err)
	}
	return d
}

// A write enqueues its deliveries in its transaction (M8 design 3.3, M8 P2c spec §2.8), with alice's webhook of acme
// taking the work items' events, its URL a 127.0.0.1 literal (spec R18):
//   - alice's PATCH of a work item made before it is exactly one webhook.deliver job: in the webhook queue, at River's
//     default priority, tried six times (the test profile's five delays and one), carrying the delivery's own id, the
//     external event's id, type, moment, workspace and actor, the work item, the changes (the name's values, the
//     description's name alone, never its HTML) and the webhook, and no project (R4);
//   - nerve's own write, an auto-archive with the app's subscribers, whose publication a subscriber after them refuses,
//     is rolled back with the job it enqueued in its transaction, which that subscriber counts there;
//   - the same auto-archive, unrefused, is one job of issue.archived without an actor, at the lowest priority, 4.
func TestWebhookEnqueueOneJobPerDeliveryInTheWritesTransaction(t *testing.T) {
	w := newIssueWorld(t)
	item := w.newWorkItem(t)
	hook := w.newHook(t, "alice", "acme", `{"url":"http://127.0.0.1:9/enqueue","issue":true}`)
	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Renamed","description_html":"<p>Secret plan</p>"}`,
		http.StatusOK)
	var updated time.Time
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT updated_at FROM issues WHERE id = $1", item).Scan(&updated); err != nil {
		t.Fatal(err)
	}

	t.Run("an account's write", func(t *testing.T) {
		got := deliverJobs(t, w)
		if len(got) != 1 {
			t.Fatalf("%d webhook.deliver jobs; want one: %+v", len(got), got)
		}
		j := got[0]
		if j.Queue != "webhook" || j.Priority != 1 || j.MaxAttempts != 6 {
			t.Errorf("job in %s at priority %d, %d attempts; want webhook, 1, 6", j.Queue, j.Priority, j.MaxAttempts)
		}
		keys := slices.Sorted(maps.Keys(j.Args))
		if want := []string{"actor_id", "changes", "delivery_id", "event_id", "occurred_at", "resource_id", "resource_kind", "type",
			"webhook_id", "workspace_id"}; !slices.Equal(keys, want) {
			t.Errorf("args' keys %q; want %q: no project (R4)", keys, want)
		}
		occurred, err := time.Parse(time.RFC3339Nano, fmt.Sprint(j.Args["occurred_at"]))
		if err != nil || !occurred.Equal(updated) {
			t.Errorf("occurred_at %v, %v; want the write's moment %s", j.Args["occurred_at"], err, updated)
		}
		changes := []any{map[string]any{"field": "name", "old_value": "Fix", "new_value": "Renamed"}, map[string]any{"field": "description"}}
		if j.Args["type"] != "issue.updated" || j.Args["workspace_id"] != w.acme.String() || j.Args["actor_id"] != w.ids["alice"].String() ||
			j.Args["resource_kind"] != "issue" || j.Args["resource_id"] != item.String() || j.Args["webhook_id"] != hook.ID.String() ||
			!reflect.DeepEqual(j.Args["changes"], changes) {
			t.Errorf("args %s; want alice's issue.updated of %s in acme to %s, its changes %v", j.Raw, item, hook.ID, changes)
		}
		delivery, errDelivery := uuid.Parse(fmt.Sprint(j.Args["delivery_id"]))
		event, errEvent := uuid.Parse(fmt.Sprint(j.Args["event_id"]))
		if errDelivery != nil || errEvent != nil || delivery == uuid.Nil() || event == uuid.Nil() || delivery == event {
			t.Errorf("delivery %v, event %v; want two ids of their own", j.Args["delivery_id"], j.Args["event_id"])
		}
		if strings.Contains(j.Raw, "Secret plan") || strings.Contains(j.Raw, "<p>") {
			t.Errorf("args %s carry the description's HTML", j.Raw)
		}
	})

	// nerve's own archiving of item, done 40 days before a business moment 20 days ahead and due then; on the real
	// clock, which the app's start-time run reads, it is not due.
	at := time.Now().Add(20 * 24 * time.Hour).UTC().Truncate(time.Microsecond)
	if _, err := w.pool.Exec(pgtest.Soon(t), "UPDATE issues SET state_id = $2, updated_at = $3 WHERE id = $1", item, w.done,
		at.Add(-40*24*time.Hour)); err != nil {
		t.Fatal(err)
	}
	if _, err := w.pool.Exec(pgtest.Soon(t), "UPDATE projects SET archive_in = 1 WHERE id = $1", w.web); err != nil {
		t.Fatal(err)
	}

	t.Run("a write rolled back", func(t *testing.T) {
		refused := errors.New("refused after the subscribers")
		inTx := -1
		refuse := shared.EventSubscriber{Name: "refuse", Types: []string{"issue.archived"}, Handle: func(ctx context.Context, e shared.Event) error {
			if err := postgres.DB(ctx, w.pool).QueryRow(ctx, "SELECT count(*) FROM river_job WHERE kind = 'webhook.deliver' AND args->>'type' = $1",
				e.Type).Scan(&inTx); err != nil {
				return err
			}
			return refused
		}}
		if n, err := autoArchiveOn(w, clocktest.At(at), appPublisher(t, w, refuse)).Execute(pgtest.Soon(t)); !errors.Is(err, refused) {
			t.Fatalf("the refused archiving = %d, %v; want its refusal", n, err)
		}
		if got := deliverJobs(t, w); inTx != 1 || len(got) != 1 {
			t.Fatalf("%d jobs of issue.archived in the transaction, %d webhook.deliver jobs after; want 1, then the PATCH's alone", inTx, len(got))
		}
	})

	t.Run("nerve's own write", func(t *testing.T) {
		if n, err := autoArchiveOn(w, clocktest.At(at), appPublisher(t, w)).Execute(pgtest.Soon(t)); err != nil || n != 1 {
			t.Fatalf("nerve's archiving = %d, %v; want the work item alone", n, err)
		}
		got := deliverJobs(t, w)
		if len(got) != 2 {
			t.Fatalf("%d webhook.deliver jobs; want the PATCH's and the archive's", len(got))
		}
		j := got[1]
		if j.Args["type"] != "issue.archived" || j.Args["actor_id"] != nil || j.Args["resource_id"] != item.String() ||
			j.Args["webhook_id"] != hook.ID.String() || j.Queue != "webhook" || j.Priority != 4 || j.MaxAttempts != 6 {
			t.Errorf("job %s in %s at priority %d, %d attempts; want nerve's issue.archived of %s to %s in webhook, at 4, 6", j.Raw, j.Queue,
				j.Priority, j.MaxAttempts, item, hook.ID)
		}
	})
}

// With webhook.delivery_enabled off, as the app wires it (M8 design 3.3), the same PATCH enqueues no job though the
// webhook takes it: a restored database's instance sends nothing until the switch is turned on.
func TestWebhookEnqueueNothingWithTheSwitchOff(t *testing.T) {
	w := newIssueWorldWith(t, func(c *config.Config) { c.Webhook.DeliveryEnabled = false })
	item := w.newWorkItem(t)
	w.newHook(t, "alice", "acme", `{"url":"http://127.0.0.1:9/enqueue","issue":true}`)
	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Renamed"}`, http.StatusOK)
	if got := deliverJobs(t, w); len(got) != 0 {
		t.Fatalf("%d webhook.deliver jobs with the switch off: %+v", len(got), got)
	}
}
