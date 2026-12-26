package bootstrap

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	webhookpg "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres"
	webhookapp "github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	webhookdomain "github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// hookLog is a webhook_logs row as the delivery tests read it.
type hookLog struct {
	OwnerID, DeliveryID uuid.UUID
	EventType           string
	Attempt             int
	Headers             map[string]string
	Body                string
	Status              *int
	ErrorKind, Answer   *string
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

// sentHeaders are the headers a delivery's request may carry (M8 P2c spec §2.12, re-106 o2): its five and those
// net/http adds itself, Connection among them, as the outbound transport keeps no connection alive, but no
// Accept-Encoding, as Post turns compression off; no Cookie, no Authorization, nothing of the app's.
var sentHeaders = []string{"Content-Type", "User-Agent", "X-Nerve-Event", "X-Nerve-Delivery", "X-Nerve-Signature", "Host",
	"Content-Length", "Connection"}

// hookTo is the webhook alice makes in the workspace slug taking kinds, the members of its body's object, as
// `"issue":true`, its URL r's (M8 P2c spec R18).
func (w issueWorld) hookTo(t *testing.T, slug, kinds string, r *receiver) hookAnswer {
	t.Helper()
	return w.newHook(t, "alice", slug, fmt.Sprintf(`{"url":%q,%s}`, r.url("/hook"), kinds))
}

// The first delivery end to end (M8 design 3.3, 3.4, 3.7, M8 P2c spec §2.10): alice's webhook of acme takes the work
// items' events, its URL a receiver on a 127.0.0.1 literal (R18). Her PATCH of a work item is one issue.updated
// request at the receiver: its body the envelope of the change and of the work item as she reads it, its five headers
// and no other but those net/http adds (§2.12), and its signature, which the secret her creation of the webhook
// answered verifies here by HMAC-SHA256 over "<t>.<body>". It is logged once, hers, with the request's headers and
// body and the receiver's 200 and body, and its row and its chain end.
func TestWebhookDeliveryPostsAWritesEventSignedAndLogsIt(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	item := w.newWorkItem(t)
	r := newReceiver(t, answers(http.StatusOK, "thanks"))
	h := w.newHook(t, "alice", "acme", fmt.Sprintf(`{"url":%q,"issue":true}`, r.url("/hooks/nerve")))
	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Renamed"}`, http.StatusOK)

	got := r.await(t, 1)[0]
	verifySignature(t, *h.Secret, got.Header.Get("X-Nerve-Signature"), got.Body)
	delivery, err := uuid.Parse(got.Header.Get("X-Nerve-Delivery"))
	if err != nil || got.Header.Get("X-Nerve-Event") != "issue.updated" || got.Header.Get("Content-Type") != "application/json" ||
		!strings.HasPrefix(got.Header.Get("User-Agent"), "Nerve-Webhook/") {
		t.Errorf("headers %v; want issue.updated, a delivery id, JSON and nerve's webhook User-Agent", got.Header)
	}
	for name := range got.Header {
		if !slices.Contains(sentHeaders, name) {
			t.Errorf("the request carried the header %s; want only %q", name, sentHeaders)
		}
	}
	var body struct {
		Type        string    `json:"type"`
		WorkspaceID uuid.UUID `json:"workspace_id"`
		ActorID     uuid.UUID `json:"actor_id"`
		Data        struct {
			ID   uuid.UUID `json:"id"`
			Name string    `json:"name"`
		} `json:"data"`
		Changes []webhookdomain.Change `json:"changes"`
	}
	if err := json.Unmarshal(got.Body, &body); err != nil {
		t.Fatal(err)
	}
	if body.Type != "issue.updated" || body.WorkspaceID != w.acme || body.ActorID != w.ids["alice"] || body.Data.ID != item ||
		body.Data.Name != "Renamed" || len(body.Changes) != 1 || body.Changes[0].Field != "name" || *body.Changes[0].NewValue != "Renamed" {
		t.Errorf("body %s; want alice's issue.updated of the work item, renamed", got.Body)
	}

	awaitCompleted(t, w.pool, h.ID)
	logs := awaitLogs(t, w.pool, h.ID, 1)
	l := logs[0]
	if len(logs) != 1 || l.OwnerID != w.ids["alice"] || l.DeliveryID != delivery || l.EventType != "issue.updated" || l.Attempt != 1 ||
		l.Body != string(got.Body) || l.Headers["X-Nerve-Signature"] != got.Header.Get("X-Nerve-Signature") || len(l.Headers) != 5 ||
		l.Status == nil || *l.Status != http.StatusOK || l.Answer == nil || *l.Answer != "thanks" || l.ErrorKind != nil {
		t.Errorf("logged %+v; want alice's one row of the request and its 200", logs)
	}
	if n := len(r.requests()); n != 1 {
		t.Errorf("the receiver was sent %d requests; want 1", n)
	}
}

// What a receiver answers never fails the log's transaction (M8 P2c spec §2.10, §2.12, R15, re-106 I3). One answering
// 200 with NULs and invalid UTF-8 in its body is sent the delivery once, and its row logs the 200 and the body as text,
// U+FFFD in their place; its row ends, a success, which clears its webhook's two failures in a row. One answering 999
// has the status logged as it came, a failure as any non-2xx: the delivery is tried again a second later, its chain
// started again by the relink, every second in this world (M8 P2d spec R4, R11), the same X-Nerve-Delivery, its second
// attempt logged too, and its webhook's failures grow with each attempt, cleared by no success (M8 P2d spec §2.3,
// re-107 I8 ①).
func TestWebhookDeliveryLogsWhatTheReceiverAnswers(t *testing.T) {
	t.Parallel()
	w := newIssueWorldWith(t, func(c *config.Config) { c.Webhook.RelinkInterval = time.Second })
	item := w.newWorkItem(t)
	nul, odd := newReceiver(t, answers(http.StatusOK, "ok\x00\xff")), newReceiver(t, answers(999, "odd\x00"))
	nulHook := w.newHook(t, "alice", "acme", fmt.Sprintf(`{"url":%q,"issue":true}`, nul.url("/nul")))
	oddHook := w.newHook(t, "alice", "acme", fmt.Sprintf(`{"url":%q,"issue":true}`, odd.url("/odd")))
	if _, err := w.pool.Exec(pgtest.Soon(t), "UPDATE webhooks SET consecutive_failures = 2, failing_since = now()"); err != nil {
		t.Fatal(err)
	}
	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Renamed"}`, http.StatusOK)

	tries := odd.await(t, 2)
	if a, b := tries[0].Header.Get("X-Nerve-Delivery"), tries[1].Header.Get("X-Nerve-Delivery"); a == "" || a != b {
		t.Errorf("the 999's attempts were deliveries %q and %q; want the same", a, b)
	}
	for n, l := range awaitLogs(t, w.pool, oddHook.ID, 2)[:2] {
		if l.Attempt != n+1 || l.Status == nil || *l.Status != 999 || l.Answer == nil || *l.Answer != "odd�" {
			t.Errorf("the 999's row %d: %+v; want attempt %d, 999 and its body as text", n, l, n+1)
		}
	}
	awaitCompleted(t, w.pool, nulHook.ID)
	logs := awaitLogs(t, w.pool, nulHook.ID, 1)
	if l := logs[0]; len(logs) != 1 || l.Status == nil || *l.Status != http.StatusOK || l.Answer == nil || *l.Answer != "ok��" {
		t.Errorf("the NULs' rows %+v; want one, its 200 and its body as text", logs)
	}
	if n := len(nul.requests()); n != 1 {
		t.Errorf("the NULs' receiver was sent %d requests; want 1", n)
	}
	if cleared, kept := storedHook(t, w.pool, nulHook.ID), storedHook(t, w.pool, oddHook.ID); cleared.Failures != 0 || cleared.FailingSince != nil ||
		kept.Failures < 4 || kept.FailingSince == nil {
		t.Errorf("failures in a row %d after the 200 with NULs, %d after the 999's two attempts; want 0, a success, and 4 or more", cleared.Failures,
			kept.Failures)
	}
}

// snapshotProbe is a Renderer that reads the workspace's name twice in the transaction its context carries, the name
// changed from beside in between, and keeps both readings and the transaction's isolation and access mode.
type snapshotProbe struct {
	pool, beside        *pgxpool.Pool
	workspace           uuid.UUID
	names               []string
	isolation, readOnly string
}

func (p *snapshotProbe) Render(ctx context.Context, _ uuid.UUID, _ webhookdomain.Resource) (shared.Rendering, error) {
	db := postgres.DB(ctx, p.pool)
	for range 2 {
		var name string
		if err := db.QueryRow(ctx, "SELECT name FROM workspaces WHERE id = $1", p.workspace).Scan(&name); err != nil {
			return shared.Rendering{}, err
		}
		p.names = append(p.names, name)
		if _, err := p.beside.Exec(ctx, "UPDATE workspaces SET name = name || ' renamed' WHERE id = $1", p.workspace); err != nil {
			return shared.Rendering{}, err
		}
	}
	err := db.QueryRow(ctx, "SELECT current_setting('transaction_isolation'), current_setting('transaction_read_only')").Scan(&p.isolation, &p.readOnly)
	return shared.Rendering{Seen: shared.RenderVisible, JSON: []byte(`{}`)}, err
}

// allowing is an Authorizer that allows everything, and opening a Sealer that opens any secret as one.
type (
	allowing struct{}
	opening  struct{}
)

func (allowing) Authorize(context.Context, shared.Actor, shared.Action, shared.Target) (shared.Grant, error) {
	return shared.Grant{WorkspaceRole: shared.RoleAdmin}, nil
}

func (opening) Seal([]byte, uuid.UUID) []byte { return nil }
func (opening) KeyID() [16]byte               { return [16]byte{} }
func (opening) Open([]byte, uuid.UUID) ([]byte, error) {
	return []byte("nrv_whs_AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8"), nil
}

// okPoster is a Poster that answers 200 and counts its requests.
type okPoster struct{ n int }

func (a *okPoster) Post(context.Context, string, map[string]string, []byte) webhookapp.Answer {
	a.n++
	return webhookapp.Answer{Status: http.StatusOK}
}

// An attempt's render sees one snapshot after its recheck, on one connection at a time (M8 P2c spec §2.10 step 4, R6,
// R10, re-106 m6, M8 P2d spec §2.7 step 4). A step of a chain seeded with one row runs over the webhook module's store
// and two transaction managers as bootstrap builds them, the writes' READ COMMITTED one and the reads' REPEATABLE
// READ, READ ONLY one, on a pool of a single connection; the render, a probe, reads the workspace's name twice while
// another connection renames it in between. Both readings are the first name, in a read-only repeatable-read
// transaction, so the reads of a render never mix two moments; and the step delivers, logs and ends the chain: had the
// recheck's transaction still held the connection when the render began its own, the render would have waited for it
// until the deadline.
func TestWebhookDeliveryRendersInOneSnapshotAfterTheRecheck(t *testing.T) {
	t.Parallel()
	dbURL := pgtest.NewDatabase(t)
	beside := openPool(t, dbURL)
	cfg, err := pgxpool.ParseConfig(dbURL)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	one, err := pgxpool.NewWithConfig(t.Context(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(one.Close)
	owner, workspace := uuid.NewV7(), uuid.NewV7()
	if _, err := beside.Exec(pgtest.Soon(t), "INSERT INTO users (id, email, password, display_name) VALUES ($1, 'owner@example.com', 'x', 'Owner')",
		owner); err != nil {
		t.Fatal(err)
	}
	if _, err := beside.Exec(pgtest.Soon(t), "INSERT INTO workspaces (id, name, slug) VALUES ($1, 'Acme', 'acme')", workspace); err != nil {
		t.Fatal(err)
	}
	seedWebhook(t, beside, workspace, owner)
	var hook uuid.UUID
	if err := beside.QueryRow(pgtest.Soon(t), "SELECT id FROM webhooks").Scan(&hook); err != nil {
		t.Fatal(err)
	}
	chain := seedPending(t, beside, hook, uuid.NewV7(), owner, 1)
	probe, poster := &snapshotProbe{pool: one, beside: beside, workspace: workspace}, &okPoster{}
	drain := webhookapp.NewDrain(webhookapp.DrainDeps{Store: webhookpg.New(one), Authorizer: allowing{}, Sealer: opening{}, Renderer: probe,
		Poster: poster, Slots: webhookapp.NewLimiter(4, time.Minute, time.Now), Tx: postgres.NewTxManager(one, 2*time.Second),
		ReadTx: postgres.NewTxManager(one, 2*time.Second, postgres.ReadOnlySnapshot()), Clock: stoppedClock{time.Now()}, RuntimeNow: time.Now,
		NewID: uuid.NewV7, Enabled: true, DisableAfter: time.Minute, Version: "test", Slice: 2 * time.Second, SlowAttempt: time.Second,
		StartedAt: time.Now(), Logger: slog.New(slog.DiscardHandler)})

	outcome, err := drain.Work(pgtest.Soon(t), hook, workspace, chain.ChainID)
	if outcome != webhookapp.DrainDone || err != nil || poster.n != 1 {
		t.Fatalf("Work = %v, %v, posted %d; want DrainDone, nil, posted once", outcome, err, poster.n)
	}
	if !slices.Equal(probe.names, []string{"Acme", "Acme"}) || probe.isolation != "repeatable read" || probe.readOnly != "on" {
		t.Errorf("the render read %q in a %s transaction, read-only %s; want Acme twice, repeatable read, read-only on", probe.names,
			probe.isolation, probe.readOnly)
	}
	var logged int
	var name string
	if err := beside.QueryRow(pgtest.Soon(t), "SELECT (SELECT count(*) FROM webhook_logs WHERE webhook_id = $1), (SELECT name FROM workspaces WHERE id = $2)",
		hook, workspace).Scan(&logged, &name); err != nil || logged != 1 || name != "Acme renamed renamed" {
		t.Errorf("logged %d, the workspace named %q, %v; want one row and the two renamings committed", logged, name, err)
	}
}

// awaitLockWait returns once a backend of the database waits for a table's lock, failing the test when none does within
// 15 s. A wait of another kind is not it: a commit that notifies, as an insert of a job does, waits for the commits of
// the other databases' that notify, one lock of the whole PostgreSQL's.
func awaitLockWait(t *testing.T, pool *pgxpool.Pool) {
	t.Helper()
	deadline := time.Now().Add(15 * time.Second)
	for {
		var waiting int
		if err := pool.QueryRow(pgtest.Soon(t), `SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()
			AND wait_event_type = 'Lock' AND wait_event = 'relation'`).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
		if waiting > 0 {
			return
		}
		if time.Now().After(deadline) {
			t.Fatal("no backend waited for a table's lock within 15s")
		}
		time.Sleep(10 * time.Millisecond)
	}
}

// The app's deliveries render in the webhook module's read-only snapshot, REPEATABLE READ, as app_modules.go wires its
// ReadTx (M8 P2c spec §2.10 step 4, R6; the wiring's guard, the controller's ruling after T10, P2b re-105 I5). A
// delivery of an issue.updated of Ship, of Bug, is worked by the app while a transaction beside it holds issue_labels:
// the render reads the work item's row, which takes its snapshot, then waits to read the work item whole, its labels
// with it, while the transaction takes Bug off Ship and commits. The request sent carries Ship with Bug, as the
// snapshot had it, though the API reads Ship without it by then; a render in a transaction of its own statements, as
// the writes' READ COMMITTED one, would read it without.
func TestWebhookDeliveryRendersInTheAppsReadOnlySnapshot(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	waitForStartupRuns(t, w.pool)
	item := w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":"Ship","label_ids":[%q]}`, w.bug))
	r := newReceiver(t, answers(http.StatusOK, ""))
	hook := w.hookTo(t, "acme", `"issue":true`, r)
	beside, err := w.pool.Begin(pgtest.Soon(t))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = beside.Rollback(context.Background()) }()
	if _, err := beside.Exec(pgtest.Soon(t), "LOCK TABLE issue_labels IN ACCESS EXCLUSIVE MODE"); err != nil {
		t.Fatal(err)
	}
	seedPending(t, w.pool, hook.ID, item, w.ids["alice"], 1)
	awaitLockWait(t, w.pool)
	if _, err := beside.Exec(pgtest.Soon(t), "UPDATE issue_labels SET deleted_at = now() WHERE issue_id = $1", item); err != nil {
		t.Fatal(err)
	}
	if err := beside.Commit(pgtest.Soon(t)); err != nil {
		t.Fatal(err)
	}

	var sent struct {
		Data struct {
			LabelIDs []uuid.UUID `json:"label_ids"`
		} `json:"data"`
	}
	if err := json.Unmarshal(r.await(t, 1)[0].Body, &sent); err != nil {
		t.Fatal(err)
	}
	var read struct {
		LabelIDs []uuid.UUID `json:"label_ids"`
	}
	decodeAnswer(t, w.send(t, "alice", http.MethodGet, "/api/v0/issues/"+item.String(), "", http.StatusOK), &read)
	if !slices.Equal(sent.Data.LabelIDs, []uuid.UUID{w.bug}) || len(read.LabelIDs) != 0 {
		t.Errorf("the delivery carried labels %v, the API reads %v after; want Bug as the snapshot had it, then none", sent.Data.LabelIDs,
			read.LabelIDs)
	}
}
