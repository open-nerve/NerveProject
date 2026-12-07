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

// testEnqueueing is the app's enqueueing of the deliveries under testConfig, as app_ports.go gives it: on, on the
// runtime clock.
func testEnqueueing(t *testing.T) webhook.Enqueueing {
	t.Helper()
	return webhook.Enqueueing{Enabled: testConfig(t, "", false).Webhook.DeliveryEnabled, RuntimeNow: time.Now}
}

// pendingRows are the webhook hook's pending rows as webhook_deliveries holds them, every column, by id: each decoded
// and as JSON.
func pendingRows(t *testing.T, w issueWorld, hook uuid.UUID) (rows []map[string]any, raw []string) {
	t.Helper()
	got, err := w.pool.Query(pgtest.Soon(t), "SELECT to_jsonb(d)::text FROM webhook_deliveries AS d WHERE webhook_id = $1 ORDER BY id", hook)
	if err != nil {
		t.Fatal(err)
	}
	raw, err = pgx.CollectRows(got, pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range raw {
		var row map[string]any
		if err := json.Unmarshal([]byte(r), &row); err != nil {
			t.Fatal(err)
		}
		rows = append(rows, row)
	}
	return rows, raw
}

// drainJob is a webhook.drain job as river_job holds it: its args, decoded, and its queue, priority and attempts.
type drainJob struct {
	Args        map[string]any
	Queue       string
	Priority    int
	MaxAttempts int
}

// drainJobs are the webhook.drain jobs of the webhook hook, by id, whatever their state, read in ctx's transaction if
// it carries one.
func drainJobs(ctx context.Context, w issueWorld, hook uuid.UUID) ([]drainJob, error) {
	rows, err := postgres.DB(ctx, w.pool).Query(ctx, `SELECT args::text, queue, priority, max_attempts FROM river_job WHERE kind = 'webhook.drain'
		AND args->>'webhook_id' = $1 ORDER BY id`, hook.String())
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (j drainJob, err error) {
		var args string
		if err := row.Scan(&args, &j.Queue, &j.Priority, &j.MaxAttempts); err != nil {
			return j, err
		}
		return j, json.Unmarshal([]byte(args), &j.Args)
	})
}

// chainOf is the token of the webhook hook's chain, "" for none, read in ctx's transaction if it carries one.
func chainOf(ctx context.Context, w issueWorld, hook uuid.UUID) (string, error) {
	var token *string
	err := postgres.DB(ctx, w.pool).QueryRow(ctx, "SELECT chain_id::text FROM webhooks WHERE id = $1", hook).Scan(&token)
	if token == nil {
		return "", err
	}
	return *token, err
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

// A write inserts its deliveries' rows and starts their chains in its transaction (M8 design 3.3, M8 P2d spec §2.4,
// §2.8, R2, R6), with alice's webhook of acme taking the work items' events, its receiver on a 127.0.0.1 literal (M8
// P2c spec R18) holding the first request it is sent:
//   - alice's PATCH of a work item made before it is a row, sent and held; her second PATCH, made meanwhile, is a row
//     readable in the table: its own id, the external event's id, type, moment, actor, the work item, the changes (the
//     name's values, the description's name alone, never its HTML), not a test delivery, never tried, no step error,
//     first due at the runtime moment of the write, every column of §2.4 and no other, no project (R4); the chain the
//     first PATCH started is the one the second found, its one webhook.drain job carrying its token, in the webhook
//     queue at River's default priority and attempts;
//   - nerve's own write, an auto-archive with the app's subscribers, whose publication a subscriber after them refuses,
//     is rolled back with the row it inserted, the chain it started and the job it enqueued in its transaction, which
//     that subscriber reads there: the row issue.archived without an actor, the chain and its job of its token;
//   - the same auto-archive, unrefused, is delivered without an actor, its chain's job at the same default priority as
//     an account's write's: no priority of its own.
func TestWebhookEnqueueOneRowPerDeliveryInTheWritesTransaction(t *testing.T) {
	w := newIssueWorld(t)
	item := w.newWorkItem(t)
	r, release := heldReceiver(t)
	hook := w.hookTo(t, "acme", `"issue":true`, r)
	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Held"}`, http.StatusOK)
	r.await(t, 1)
	before := time.Now()
	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Renamed","description_html":"<p>Secret plan</p>"}`,
		http.StatusOK)
	after := time.Now()
	var updated time.Time
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT updated_at FROM issues WHERE id = $1", item).Scan(&updated); err != nil {
		t.Fatal(err)
	}

	t.Run("an account's write", func(t *testing.T) {
		rows, raw := pendingRows(t, w, hook.ID)
		if len(rows) != 2 {
			t.Fatalf("%d pending rows %q; want the one held and the second PATCH's", len(rows), raw)
		}
		row := rows[1]
		if keys, want := slices.Sorted(maps.Keys(row)), []string{"actor_id", "attempts", "changes", "errors", "event_id", "event_type", "id",
			"next_attempt_at", "occurred_at", "ping", "resource_id", "resource_kind", "webhook_id"}; !slices.Equal(keys, want) {
			t.Errorf("columns %q; want %q: no project, no workspace (R4)", keys, want)
		}
		occurred, errOccurred := time.Parse(time.RFC3339Nano, fmt.Sprint(row["occurred_at"]))
		due, errDue := time.Parse(time.RFC3339Nano, fmt.Sprint(row["next_attempt_at"]))
		if errOccurred != nil || !occurred.Equal(updated) || errDue != nil || due.Before(before.Truncate(time.Microsecond)) || due.After(after) {
			t.Errorf("occurred at %v, due at %v; want the write's moment %s, and due between %s and %s", row["occurred_at"], row["next_attempt_at"],
				updated, before, after)
		}
		changes := []any{map[string]any{"field": "name", "old_value": "Held", "new_value": "Renamed"}, map[string]any{"field": "description"}}
		if row["event_type"] != "issue.updated" || row["actor_id"] != w.ids["alice"].String() || row["resource_kind"] != "issue" ||
			row["resource_id"] != item.String() || row["webhook_id"] != hook.ID.String() || row["ping"] != false || row["attempts"] != 0.0 ||
			row["errors"] != 0.0 || !reflect.DeepEqual(row["changes"], changes) {
			t.Errorf("row %s; want alice's issue.updated of %s to %s, its changes %v, never tried", raw[1], item, hook.ID, changes)
		}
		delivery, errDelivery := uuid.Parse(fmt.Sprint(row["id"]))
		event, errEvent := uuid.Parse(fmt.Sprint(row["event_id"]))
		if errDelivery != nil || errEvent != nil || delivery == uuid.Nil() || event == uuid.Nil() || delivery == event {
			t.Errorf("delivery %v, event %v; want two ids of their own", row["id"], row["event_id"])
		}
		if strings.Contains(raw[1], "Secret plan") || strings.Contains(raw[1], "<p>") {
			t.Errorf("row %s carries the description's HTML", raw[1])
		}
		token, err := chainOf(t.Context(), w, hook.ID)
		jobs, errJobs := drainJobs(t.Context(), w, hook.ID)
		if err != nil || errJobs != nil || token == "" || len(jobs) != 1 {
			t.Fatalf("chain %q, %v; drain jobs %+v, %v; want a chain and its one job", token, err, jobs, errJobs)
		}
		if j := jobs[0]; j.Args["chain_id"] != token || j.Args["workspace_id"] != w.acme.String() || j.Queue != "webhook" || j.Priority != 1 ||
			j.MaxAttempts != 25 {
			t.Errorf("drain job %+v; want the chain %s of acme, in webhook, at 1, 25 attempts", j, token)
		}
	})

	release()
	r.await(t, 2)
	awaitCompleted(t, w.pool, hook.ID)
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
		var inTx []string
		refuse := shared.EventSubscriber{Name: "refuse", Types: []string{"issue.archived"}, Handle: func(ctx context.Context, e shared.Event) error {
			var n int
			var archived bool
			if err := postgres.DB(ctx, w.pool).QueryRow(ctx, `SELECT count(*), coalesce(bool_and(event_type = $2 AND actor_id IS NULL), false)
				FROM webhook_deliveries WHERE webhook_id = $1`, hook.ID, e.Type).Scan(&n, &archived); err != nil {
				return err
			}
			token, err := chainOf(ctx, w, hook.ID)
			if err != nil {
				return err
			}
			jobs, err := drainJobs(ctx, w, hook.ID)
			if err != nil {
				return err
			}
			inTx = []string{fmt.Sprintf("%d rows, nerve's issue.archived %t", n, archived), fmt.Sprintf("chain %t", token != ""),
				fmt.Sprintf("jobs %d, the last of the chain %t", len(jobs), len(jobs) > 0 && jobs[len(jobs)-1].Args["chain_id"] == token)}
			return refused
		}}
		if n, err := autoArchiveOn(w, clocktest.At(at), appPublisher(t, w, refuse)).Execute(pgtest.Soon(t)); !errors.Is(err, refused) {
			t.Fatalf("the refused archiving = %d, %v; want its refusal", n, err)
		}
		if want := []string{"1 rows, nerve's issue.archived true", "chain true", "jobs 2, the last of the chain true"}; !slices.Equal(inTx, want) {
			t.Fatalf("in the archiving's transaction %q; want %q", inTx, want)
		}
		rows, raw := pendingRows(t, w, hook.ID)
		token, err := chainOf(t.Context(), w, hook.ID)
		jobs, errJobs := drainJobs(t.Context(), w, hook.ID)
		if len(rows) != 0 || token != "" || len(jobs) != 1 || errors.Join(err, errJobs) != nil {
			t.Fatalf("after the rollback: rows %q, chain %q, drain jobs %d, %v; want none, none and the first chain's alone", raw, token, len(jobs),
				errors.Join(err, errJobs))
		}
	})

	t.Run("nerve's own write", func(t *testing.T) {
		if n, err := autoArchiveOn(w, clocktest.At(at), appPublisher(t, w)).Execute(pgtest.Soon(t)); err != nil || n != 1 {
			t.Fatalf("nerve's archiving = %d, %v; want the work item alone", n, err)
		}
		var sent sentEnvelope
		got := r.await(t, 3)[2]
		jobs, err := drainJobs(t.Context(), w, hook.ID)
		if json.Unmarshal(got.Body, &sent) != nil || sent.Type != "issue.archived" || sent.ActorID != nil || err != nil || len(jobs) != 2 ||
			jobs[1].Priority != jobs[0].Priority {
			t.Errorf("sent %s, drain jobs %+v, %v; want nerve's issue.archived, its chain's job at the account's write's priority", got.Body, jobs, err)
		}
	})
}

// With webhook.delivery_enabled off, as the app wires it (M8 design 3.3), the same PATCH inserts no row and starts no
// chain though the webhook takes it: a restored database's instance sends nothing until the switch is turned on.
func TestWebhookEnqueueNothingWithTheSwitchOff(t *testing.T) {
	w := newIssueWorldWith(t, func(c *config.Config) { c.Webhook.DeliveryEnabled = false })
	item := w.newWorkItem(t)
	hook := w.newHook(t, "alice", "acme", `{"url":"http://127.0.0.1:9/enqueue","issue":true}`)
	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Renamed"}`, http.StatusOK)
	rows, raw := pendingRows(t, w, hook.ID)
	token, err := chainOf(t.Context(), w, hook.ID)
	jobs, errJobs := drainJobs(t.Context(), w, hook.ID)
	if len(rows) != 0 || token != "" || len(jobs) != 0 || errors.Join(err, errJobs) != nil {
		t.Fatalf("with the switch off: rows %q, chain %q, drain jobs %d, %v; want none", raw, token, len(jobs), errors.Join(err, errJobs))
	}
}
