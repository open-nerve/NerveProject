package bootstrap

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	webhookpg "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres"
	webhookriver "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/river"
	webhookapp "github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// seedWebhook writes, directly, an undeleted webhook of workspace (M8 P2b
// spec §2.7), owned, created and last changed by owner, to a URL of its
// own, its secret any 80 bytes, as long as the module seals one, under any
// 16-byte key id: the deletion and purge guards write the webhook module's
// rows as fixtures, whose deletion with the workspace stamps them (R12). It
// is on and takes the work items' events, so a work item's write through
// the app's publisher after it enqueues a delivery to it (M8 P2c spec
// §2.8); the guards' writes after the seed enqueue none: seedWorkspace's go
// through a route that discards its events, the others write no work item
// (re-106 o7).
func seedWebhook(t *testing.T, pool *pgxpool.Pool, workspace, owner uuid.UUID) {
	t.Helper()
	id := uuid.NewV7()
	if tag, err := pool.Exec(pgtest.Soon(t), `INSERT INTO webhooks (id, workspace_id, url, secret_ciphertext, secret_key_id, owner_id, issue,
			created_by_id, updated_by_id, created_at, updated_at)
		VALUES ($1, $2, $3, decode(repeat('01', 80), 'hex'), decode(repeat('ab', 16), 'hex'), $4, true, $4, $4, now(), now())`,
		id, workspace, "http://127.0.0.1:9/"+id.String(), owner); err != nil || tag.RowsAffected() != 1 {
		t.Fatalf("seeding a webhook of %s: %d rows, %v; want 1", workspace, tag.RowsAffected(), err)
	}
}

// awaitCall waits, at most 10 s, for the row of requestID, and returns it:
// one row, or the test fails.
func awaitCall(t *testing.T, pool *pgxpool.Pool, requestID string) loggedCall {
	t.Helper()
	for deadline := time.Now().Add(10 * time.Second); ; time.Sleep(20 * time.Millisecond) {
		switch rows := queryCalls(t, pool, "request_id = $1", requestID); {
		case len(rows) == 1:
			return rows[0]
		case len(rows) > 1:
			t.Fatalf("the call log has %d rows of %s, want one: %+v", len(rows), requestID, rows)
		case time.Now().After(deadline):
			t.Fatalf("the call log has no row of %s 10 s after its answer", requestID)
		}
	}
}

// seedPending inserts n pending rows of the webhook hook, each an issue.updated of the work item item by actor without a
// change, at the test process's now and due then (re-107 m13 ①), in a transaction of its own, beside any write; then,
// in it, as the subscriber does, starts the webhook's chain unless it has one and enqueues the drain of the chain it
// started (M8 P2d spec §2.8, re-107 I8 ②). The app, if any, drains it. It answers the chain started, the zero one when
// the webhook had a chain.
func seedPending(t *testing.T, pool *pgxpool.Pool, hook, item, actor uuid.UUID, n int) webhookapp.Chain {
	t.Helper()
	client, err := jobs.NewInserter(pool)
	if err != nil {
		t.Fatal(err)
	}
	ids, now := make([]uuid.UUID, n), time.Now()
	for i := range ids {
		ids[i] = uuid.NewV7()
	}
	var started []webhookapp.Chain
	if err := postgres.NewTxManager(pool, 10*time.Second).WithinTx(pgtest.Soon(t), func(ctx context.Context) (err error) {
		if _, err = postgres.DB(ctx, pool).Exec(ctx, `INSERT INTO webhook_deliveries (id, webhook_id, event_id, event_type, occurred_at,
				actor_id, resource_kind, resource_id, changes, ping, next_attempt_at)
			SELECT id, $2, uuidv7(), 'issue.updated', $3, $4, 'issue', $5, '[]', false, $3 FROM unnest($1::uuid[]) AS id`, ids, hook, now, actor,
			item); err != nil {
			return err
		}
		if started, err = webhookpg.New(pool).StartChains(ctx, []uuid.UUID{hook}, now); err != nil {
			return err
		}
		return webhookriver.NewDrains(jobInserter{client: client}).Enqueue(ctx, started)
	}); err != nil {
		t.Fatal(err)
	}
	if len(started) == 0 {
		return webhookapp.Chain{}
	}
	return started[0]
}

// awaitLogs returns the webhook hook's log rows, by attempt, once it has at least n, failing the test when it has not
// within 15 s.
func awaitLogs(t *testing.T, pool *pgxpool.Pool, hook uuid.UUID, n int) []hookLog {
	t.Helper()
	deadline := time.Now().Add(15 * time.Second)
	for {
		rows, err := pool.Query(pgtest.Soon(t), `SELECT owner_id, delivery_id, event_type, attempt, request_headers, request_body, response_status,
			error_kind, response_body FROM webhook_logs WHERE webhook_id = $1 ORDER BY attempt, created_at, id`, hook)
		if err != nil {
			t.Fatal(err)
		}
		got, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (hookLog, error) {
			var l hookLog
			var headers []byte
			if err := row.Scan(&l.OwnerID, &l.DeliveryID, &l.EventType, &l.Attempt, &headers, &l.Body, &l.Status, &l.ErrorKind, &l.Answer); err != nil {
				return l, err
			}
			return l, json.Unmarshal(headers, &l.Headers)
		})
		if err != nil {
			t.Fatal(err)
		}
		if len(got) >= n {
			return got
		}
		if time.Now().After(deadline) {
			t.Fatalf("webhook %s logged %d requests within 15s; want %d", hook, len(got), n)
		}
		time.Sleep(25 * time.Millisecond)
	}
}

// awaitCompleted returns once the webhook hook has no pending row and no chain, failing the test when it has either
// within 15 s: its deliveries made, given up or ended, and its chain ended (M8 P2d spec §2.8, re-107 I8 ③). A write
// that answered committed its rows and their chain, so none of its deliveries is missed; none needs a log row.
func awaitCompleted(t *testing.T, pool *pgxpool.Pool, hook uuid.UUID) {
	t.Helper()
	deadline := time.Now().Add(15 * time.Second)
	for {
		var pending int
		var chained bool
		if err := pool.QueryRow(pgtest.Soon(t), `SELECT (SELECT count(*) FROM webhook_deliveries WHERE webhook_id = $1),
			coalesce((SELECT chain_id IS NOT NULL FROM webhooks WHERE id = $1), false)`, hook).Scan(&pending, &chained); err != nil {
			t.Fatal(err)
		}
		if pending == 0 && !chained {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("webhook %s has %d pending rows, a chain %t, after 15s; want none of either", hook, pending, chained)
		}
		time.Sleep(25 * time.Millisecond)
	}
}

// insertNotifyGap paces the writes whose deliveries a test awaits in turn: River's inserter tells the webhook queue's
// workers of a job it inserts only when it told them of none in the 100 ms before (its FetchCooldown,
// river@v0.47.0/client.go:865, internal/notifylimiter); a job inserted sooner waits for their next poll, up to a second.
const insertNotifyGap = 120 * time.Millisecond

// hookAnswer is a webhook as the API answers it; Secret is nil when the
// answer has no secret.
type hookAnswer struct {
	ID                  uuid.UUID  `json:"id"`
	WorkspaceID         uuid.UUID  `json:"workspace_id"`
	URL                 string     `json:"url"`
	OwnerID             uuid.UUID  `json:"owner_id"`
	Project             bool       `json:"project"`
	Issue               bool       `json:"issue"`
	Cycle               bool       `json:"cycle"`
	Module              bool       `json:"module"`
	IssueComment        bool       `json:"issue_comment"`
	IsActive            bool       `json:"is_active"`
	DisabledReason      *string    `json:"disabled_reason"`
	ConsecutiveFailures int        `json:"consecutive_failures"`
	FailingSince        *time.Time `json:"failing_since"`
	SecretAvailable     bool       `json:"secret_available"`
	Secret              *string    `json:"secret"`
}

func hookPath(id uuid.UUID) string { return "/api/v0/webhooks/" + id.String() }

func hookRegeneration(id uuid.UUID) string { return hookPath(id) + "/regenerate-secret" }

func hookOf(t *testing.T, answer string) (h hookAnswer) { decodeAnswer(t, answer, &h); return h }

// hookBody is the JSON body {"url": url}.
func hookBody(url string) string {
	b, _ := json.Marshal(map[string]string{"url": url})
	return string(b)
}

func storedHook(t *testing.T, pool *pgxpool.Pool, id uuid.UUID) hookRow {
	t.Helper()
	var r hookRow
	if err := pool.QueryRow(pgtest.Soon(t), `SELECT url, owner_id, secret_ciphertext, secret_key_id, is_active, disabled_reason,
			consecutive_failures, failing_since, updated_at, updated_by_id, deleted_at, h::text FROM webhooks h WHERE id = $1`, id).Scan(&r.URL,
		&r.OwnerID, &r.Sealed, &r.KeyID, &r.Active, &r.Reason, &r.Failures, &r.FailingSince, &r.UpdatedAt, &r.UpdatedBy, &r.DeletedAt, &r.Text); err != nil {
		t.Fatalf("reading the webhook %s: %v", id, err)
	}
	return r
}

// queuedRows are the pending rows of the webhook hook, by id.
func queuedRows(t *testing.T, pool *pgxpool.Pool, hook uuid.UUID) []queuedRow {
	t.Helper()
	rows, err := pool.Query(pgtest.Soon(t), "SELECT id, attempts FROM webhook_deliveries WHERE webhook_id = $1 ORDER BY id", hook)
	if err != nil {
		t.Fatal(err)
	}
	got, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (r queuedRow, err error) { return r, row.Scan(&r.ID, &r.Attempts) })
	if err != nil {
		t.Fatal(err)
	}
	return got
}

// hookTo is the webhook alice makes in the workspace slug taking kinds, the members of its body's object, as
// `"issue":true`, its URL r's (M8 P2c spec R18).
func (w issueWorld) hookTo(t *testing.T, slug, kinds string, r *receiver) hookAnswer {
	t.Helper()
	return w.newHook(t, "alice", slug, fmt.Sprintf(`{"url":%q,%s}`, r.url("/hook"), kinds))
}

// newHook is the webhook the account name creates in the workspace slug
// with body: 201, his, its secret available and answered this once, of the
// format (secretPattern).
func (w issueWorld) newHook(t *testing.T, name, slug, body string) hookAnswer {
	t.Helper()
	h := hookOf(t, w.send(t, name, http.MethodPost, hooksOf(slug), body, http.StatusCreated))
	if h.Secret == nil || !secretPattern.MatchString(*h.Secret) || !h.SecretAvailable || h.OwnerID != w.ids[name] {
		t.Fatalf("%s's new webhook %+v; want his, its secret nrv_whs_ and 43 characters of base64url, available", name, h)
	}
	return h
}

// listedHooks are the webhooks of the workspace slug the account name lists.
func (w issueWorld) listedHooks(t *testing.T, name, slug string) []hookAnswer {
	t.Helper()
	var list struct {
		Data []hookAnswer `json:"data"`
	}
	decodeAnswer(t, w.send(t, name, http.MethodGet, hooksOf(slug), "", http.StatusOK), &list)
	return list.Data
}

// pinged is the delivery id of the test delivery of the webhook hook the account name asks for: 202.
func (w issueWorld) pinged(t *testing.T, name string, hook uuid.UUID) uuid.UUID {
	t.Helper()
	var accepted struct {
		DeliveryID uuid.UUID `json:"delivery_id"`
	}
	decodeAnswer(t, w.send(t, name, http.MethodPost, hookPath(hook)+"/ping", "", http.StatusAccepted), &accepted)
	return accepted.DeliveryID
}
