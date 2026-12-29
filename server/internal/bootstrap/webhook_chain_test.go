package bootstrap

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	webhookpg "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres"
	webhookriver "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/river"
	webhookapp "github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// insertPending inserts, alone, a pending row of the webhook hook (M8 P2d spec §2.4), an event of type about the work
// item item by actor without a change, of the business moment occurred and due at due, both the test process's
// (re-107 m13 ①); it starts no chain. It answers the row's id, its delivery's.
func insertPending(t *testing.T, pool *pgxpool.Pool, hook, item, actor uuid.UUID, eventType string, occurred, due time.Time) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	if _, err := pool.Exec(pgtest.Soon(t), `INSERT INTO webhook_deliveries (id, webhook_id, event_id, event_type, occurred_at, actor_id,
			resource_kind, resource_id, changes, ping, next_attempt_at)
		VALUES ($1, $2, uuidv7(), $3, $4, $5, 'issue', $6, '[]', false, $7)`, id, hook, eventType, occurred, actor, item, due); err != nil {
		t.Fatal(err)
	}
	return id
}

// inTx runs fn in a write transaction of the test's own on pool, with River's inserter as the app's modules have it.
func inTx(t *testing.T, pool *pgxpool.Pool, fn func(ctx context.Context, drains *webhookriver.Drains) error) {
	t.Helper()
	client, err := jobs.NewInserter(pool)
	if err != nil {
		t.Fatal(err)
	}
	if err := postgres.NewTxManager(pool, 10*time.Second).WithinTx(pgtest.Soon(t), func(ctx context.Context) error {
		return fn(ctx, webhookriver.NewDrains(jobInserter{client: client}))
	}); err != nil {
		t.Fatal(err)
	}
}

// startChain starts the webhook hook's chain, as a write does at its commit, and enqueues its drain, in one
// transaction (M8 P2d spec §2.8): none when it has a chain.
func startChain(t *testing.T, pool *pgxpool.Pool, hook uuid.UUID) {
	t.Helper()
	inTx(t, pool, func(ctx context.Context, drains *webhookriver.Drains) error {
		started, err := webhookpg.New(pool).StartChains(ctx, []uuid.UUID{hook}, time.Now())
		if err != nil {
			return err
		}
		return drains.Enqueue(ctx, started)
	})
}

// enqueueDrain enqueues a webhook.drain of the chain c, whatever the webhook's token, and answers the job's id.
func enqueueDrain(t *testing.T, pool *pgxpool.Pool, c webhookapp.Chain) int64 {
	t.Helper()
	var id int64
	inTx(t, pool, func(ctx context.Context, drains *webhookriver.Drains) error {
		if err := drains.Enqueue(ctx, []webhookapp.Chain{c}); err != nil {
			return err
		}
		return postgres.DB(ctx, pool).QueryRow(ctx, "SELECT max(id) FROM river_job WHERE kind = 'webhook.drain' AND args->>'webhook_id' = $1",
			c.WebhookID.String()).Scan(&id)
	})
	return id
}

// jobState is the state of River's job id.
func jobState(t *testing.T, pool *pgxpool.Pool, id int64) string {
	t.Helper()
	var state string
	if err := pool.QueryRow(pgtest.Soon(t), "SELECT state FROM river_job WHERE id = $1", id).Scan(&state); err != nil {
		t.Fatal(err)
	}
	return state
}

// One chain a webhook, one drain a chain (M8 design 3.3, M8 P2d spec §2.9, R2, R17): the receiver of alice's webhook
// of acme holds the first request it is sent, her first write's. Her other 19 writes, made at once meanwhile, are each
// a row of the chain her first started: River holds that chain's one webhook.drain, whatever its state, and the
// webhook the token it carries, as no write starts a chain while the webhook has one. Released, the receiver answers
// each request in 200 ms; sampled every 20 ms, River holds at most one unfinished webhook.drain of the webhook (two
// read twice in a row would be two chains; once, a handover's instant, re-107 m10 ②) and no delivery is sent twice.
// Once quiet, the webhook has no pending row and no chain, and each write was logged once. The last of the 19 to pass
// the project's write gate waits there for the others, however long they take (patientRequests).
func TestWebhookChainIsOneDrainPerWebhook(t *testing.T) {
	t.Parallel()
	w := newIssueWorldWith(t, patientRequests)
	item := w.newWorkItem(t)
	held := make(chan struct{})
	var once sync.Once
	release := func() { once.Do(func() { close(held) }) }
	r := newReceiver(t, func(_ received, before int) (int, []byte) {
		if before == 0 {
			<-held
		}
		time.Sleep(200 * time.Millisecond)
		return http.StatusOK, nil
	})
	t.Cleanup(release)
	hook := w.hookTo(t, "acme", `"issue":true`, r)
	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Write 0"}`, http.StatusOK)
	r.await(t, 1)
	token, err := chainOf(t.Context(), w, hook.ID)
	if err != nil || token == "" {
		t.Fatalf("the chain while its first request is held: %q, %v; want one", token, err)
	}
	writes := make([]reply, 20)
	var burst sync.WaitGroup
	for n := 1; n < 20; n++ {
		burst.Go(func() {
			writes[n] = w.replyTo(http.MethodPatch, "/api/v0/issues/"+item.String(), fmt.Sprintf(`{"name":"Write %d"}`, n))
		})
	}
	burst.Wait()
	for n := 1; n < 20; n++ {
		if writes[n].status != http.StatusOK {
			t.Fatalf("write %d = %v; want 200", n, writes[n])
		}
	}
	jobs, err := drainJobs(t.Context(), w, hook.ID)
	now, errNow := chainOf(t.Context(), w, hook.ID)
	if err != nil || errNow != nil || len(jobs) != 1 || jobs[0].Args["chain_id"] != token || now != token {
		t.Fatalf("20 writes while the chain %s lives: drain jobs %+v, the chain %s, %v %v; want its job alone, it unchanged", token, jobs, now,
			err, errNow)
	}

	release()
	twice := 0
	for deadline := time.Now().Add(15 * time.Second); ; time.Sleep(20 * time.Millisecond) {
		var unfinished, pending int
		var chained bool
		if err := w.pool.QueryRow(pgtest.Soon(t), `SELECT (SELECT count(*) FROM river_job WHERE kind = 'webhook.drain'
				AND args->>'webhook_id' = $1 AND state NOT IN ('completed', 'cancelled', 'discarded')),
			(SELECT count(*) FROM webhook_deliveries WHERE webhook_id = $2), (SELECT chain_id IS NOT NULL FROM webhooks WHERE id = $2)`,
			hook.ID.String(), hook.ID).Scan(&unfinished, &pending, &chained); err != nil {
			t.Fatal(err)
		}
		if twice++; unfinished < 2 {
			twice = 0
		}
		if twice == 2 {
			t.Fatalf("%d unfinished webhook.drain jobs of the webhook read twice in a row; want one at most", unfinished)
		}
		if pending == 0 && !chained && unfinished == 0 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("15s after the release: %d pending rows, a chain %t, %d unfinished jobs; want none", pending, chained, unfinished)
		}
	}
	sent := map[string]int{}
	for _, got := range r.requests() {
		sent[got.Header.Get("X-Nerve-Delivery")]++
	}
	logs := awaitLogs(t, w.pool, hook.ID, 20)
	logged := map[uuid.UUID]int{}
	for _, l := range logs {
		logged[l.DeliveryID]++
	}
	if len(sent) != 20 || len(r.requests()) != 20 || len(logs) != 20 || len(logged) != 20 {
		t.Errorf("sent %d requests of %d deliveries, logged %d rows of %d; want each of the 20 writes once", len(r.requests()), len(sent),
			len(logs), len(logged))
	}
}

// A chain leaves no row behind (M8 design 3.3, M8 P2d spec §2.9, R2, R4, R11): the receiver of alice's webhook of acme
// answers each delivery's first attempt 500 and its second 200, the world trying a delivery again a second after it
// failed and relinking every second, so that a chain often ends with only rows waiting for their retries. Writes come
// in three bursts of four; sampled throughout, in one statement reading both tables (re-108 m10 ④), the webhook, while
// it has a pending row, has a chain, or a wake_at no later than its rows' earliest. After the last burst each delivery
// is logged twice, its first attempt failed and its second delivered, and none is left. A wiring-level observation:
// when a chain ends is River's poll's to say, which no seed fixes (re-107 m13 ③); the fence's three directions (T5)
// and the subscriber's order (T8) are the deterministic guards.
func TestWebhookChainLeavesNoRowBehind(t *testing.T) {
	t.Parallel()
	w := newIssueWorldWith(t, func(c *config.Config) {
		c.Webhook.RetryDelays, c.Webhook.RelinkInterval = []time.Duration{time.Second}, time.Second
	})
	item := w.newWorkItem(t)
	var mu sync.Mutex
	tried := map[string]bool{}
	r := newReceiver(t, func(got received, _ int) (int, []byte) {
		mu.Lock()
		defer mu.Unlock()
		if id := got.Header.Get("X-Nerve-Delivery"); !tried[id] {
			tried[id] = true
			return http.StatusInternalServerError, nil
		}
		return http.StatusOK, nil
	})
	hook := w.hookTo(t, "acme", `"issue":true`, r)
	stopping, sampled := make(chan struct{}), make(chan []string, 1)
	stop := sync.OnceFunc(func() { close(stopping) })
	t.Cleanup(stop)
	go func() {
		var broken []string
		for samples := 0; ; samples++ {
			select {
			case <-stopping:
				sampled <- append(broken, fmt.Sprintf("%d samples", samples))
				return
			case <-time.After(10 * time.Millisecond):
			}
			var rows int
			var chained bool
			var wake, earliest *time.Time
			if err := w.pool.QueryRow(context.Background(), `SELECT count(d.id), h.chain_id IS NOT NULL, h.wake_at, min(d.next_attempt_at)
				FROM webhooks AS h LEFT JOIN webhook_deliveries AS d ON d.webhook_id = h.id WHERE h.id = $1
				GROUP BY h.id`, hook.ID).Scan(&rows, &chained, &wake, &earliest); err != nil {
				broken = append(broken, err.Error())
				continue
			}
			if rows > 0 && !chained && (wake == nil || wake.After(*earliest)) {
				broken = append(broken, fmt.Sprintf("%d rows, no chain, wake_at %v, the earliest due %v", rows, wake, earliest))
			}
		}
	}()
	for burst := range 3 {
		for n := range 4 {
			w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), fmt.Sprintf(`{"name":"Burst %d, %d"}`, burst, n), http.StatusOK)
		}
		time.Sleep(1300 * time.Millisecond)
	}
	logs := awaitLogs(t, w.pool, hook.ID, 24)
	awaitCompleted(t, w.pool, hook.ID)
	stop()
	broken := <-sampled
	t.Logf("sampled the chain's invariant: %s", broken[len(broken)-1])
	if broken = broken[:len(broken)-1]; len(broken) > 0 {
		t.Errorf("the webhook had pending rows and neither a chain nor a wake_at by them: %s", strings.Join(broken, "; "))
	}
	attempts := map[uuid.UUID][]string{}
	for _, l := range logs {
		answered := "none"
		if l.Status != nil {
			answered = fmt.Sprint(*l.Status)
		}
		attempts[l.DeliveryID] = append(attempts[l.DeliveryID], fmt.Sprintf("attempt %d %s", l.Attempt, answered))
	}
	for id, got := range attempts {
		if want := []string{"attempt 1 500", "attempt 2 200"}; !slices.Equal(got, want) {
			t.Errorf("delivery %s logged %q; want %q", id, got, want)
		}
	}
	if len(logs) != 24 || len(attempts) != 12 {
		t.Errorf("logged %d rows of %d deliveries; want two of each of the 12 writes", len(logs), len(attempts))
	}
}

// A stuck chain is reclaimed with a new token, and a job of a token taken over does nothing (M8 design 3.3, M8 P2d
// spec §2.9, R2, R12, the controller's Q4; re-108 I3 ③): in a world that relinks every second, alice's webhook of acme
// has a pending row and a chain of token A with no job, its beat the test's now, a job lost.
//   - ① a webhook.drain of another token, B, is enqueued: it completes, sending nothing, the row pending, A the token;
//   - ② the chain's beat put 3 minutes back, past the lease: the relink gives it a new token and a job, whose request
//     the receiver holds;
//   - ③ meanwhile a webhook.drain of A, the token taken over, is enqueued: it completes, the receiver holding one
//     request still. Released, the row is delivered, sent once, and the chain ends.
func TestWebhookAStuckChainIsReclaimed(t *testing.T) {
	t.Parallel()
	w := newIssueWorldWith(t, func(c *config.Config) { c.Webhook.RelinkInterval = time.Second })
	item := w.newWorkItem(t)
	r, release := heldReceiver(t)
	hook := w.hookTo(t, "acme", `"issue":true`, r)
	now := time.Now()
	row := insertPending(t, w.pool, hook.ID, item, w.ids["alice"], "issue.updated", now, now)
	a := webhookapp.Chain{WebhookID: hook.ID, WorkspaceID: w.acme, ChainID: uuid.NewV7()}
	if _, err := w.pool.Exec(pgtest.Soon(t), "UPDATE webhooks SET chain_id = $2, chain_beat_at = $3 WHERE id = $1", hook.ID, a.ChainID,
		now); err != nil {
		t.Fatal(err)
	}
	ran := func(step string, job int64, requests int) {
		t.Helper()
		for deadline := time.Now().Add(15 * time.Second); jobState(t, w.pool, job) != "completed" && len(r.requests()) <= requests; time.Sleep(25 * time.Millisecond) {
			if time.Now().After(deadline) {
				t.Fatalf("%s: job %d %s after 15s; want it completed", step, job, jobState(t, w.pool, job))
			}
		}
		if state, n := jobState(t, w.pool, job), len(r.requests()); state != "completed" || n != requests {
			t.Fatalf("%s: job %d %s, %d requests; want it completed, %d sent", step, job, state, n, requests)
		}
	}

	ran("① another token's job", enqueueDrain(t, w.pool, webhookapp.Chain{WebhookID: hook.ID, WorkspaceID: w.acme, ChainID: uuid.NewV7()}), 0)
	token, err := chainOf(t.Context(), w, hook.ID)
	if pending := queuedRows(t, w.pool, hook.ID); err != nil || token != a.ChainID.String() || len(pending) != 1 || pending[0].Attempts != 0 {
		t.Fatalf("after another token's job: the chain %s, %v, rows %+v; want A, %s, its row untried", token, err, pending, a.ChainID)
	}

	if _, err := w.pool.Exec(pgtest.Soon(t), "UPDATE webhooks SET chain_beat_at = $2 WHERE id = $1", hook.ID,
		time.Now().Add(-3*time.Minute)); err != nil {
		t.Fatal(err)
	}
	r.await(t, 1)
	if token, err = chainOf(t.Context(), w, hook.ID); err != nil || token == "" || token == a.ChainID.String() {
		t.Errorf("reclaimed: the chain %q, %v; want a new token", token, err)
	}

	ran("③ the token taken over's job", enqueueDrain(t, w.pool, a), 1)
	release()
	awaitCompleted(t, w.pool, hook.ID)
	logs := awaitLogs(t, w.pool, hook.ID, 1)
	if got := r.requests(); len(got) != 1 || got[0].Header.Get("X-Nerve-Delivery") != row.String() || len(logs) != 1 {
		t.Errorf("the reclaimed chain sent %d requests, logged %+v; want its row's once", len(got), logs)
	}
}

// A poison row lets the chain move on (M8 design 3.3, M8 P2d spec §2.9, R12, re-107 I3): alice's webhook of acme has,
// at the head of its chain, a pending row of an external type no catalog holds, then a good one. The good one is
// delivered, and when it is, the poison row has already ended: gone from the table, with no log row, logged once as
// an ERROR; not put off to be tried again.
func TestWebhookAPoisonRowLetsTheChainMoveOn(t *testing.T) {
	t.Parallel()
	dbURL := pgtest.NewDatabase(t)
	var logs lockedBuffer
	a := buildAppLogging(t, testConfig(t, dbURL, false), migrations.FS(), slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelError})))
	w := prepareIssueWorld(t, issueWorld{contract: apitest.Load(t), base: runBuiltApp(t, a), pool: openPool(t, dbURL), tokens: map[string]string{},
		ids: map[string]uuid.UUID{}})
	item := w.newWorkItem(t)
	var mu sync.Mutex
	var poison uuid.UUID
	var left []int
	r := newReceiver(t, func(received, int) (int, []byte) {
		mu.Lock()
		defer mu.Unlock()
		var n int
		if err := w.pool.QueryRow(context.Background(), "SELECT count(*) FROM webhook_deliveries WHERE id = $1", poison).Scan(&n); err != nil {
			n = -1
		}
		left = append(left, n)
		return http.StatusOK, nil
	})
	hook := w.hookTo(t, "acme", `"issue":true`, r)
	now := time.Now()
	mu.Lock()
	poison = insertPending(t, w.pool, hook.ID, item, w.ids["alice"], "issue.exploded", now, now.Add(-time.Second))
	mu.Unlock()
	good := insertPending(t, w.pool, hook.ID, item, w.ids["alice"], "issue.updated", now, now)
	startChain(t, w.pool, hook.ID)

	r.await(t, 1)
	awaitLogs(t, w.pool, hook.ID, 1)
	mu.Lock()
	then := slices.Clone(left)
	mu.Unlock()
	var poisonLogged int
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM webhook_logs WHERE delivery_id = $1", poison).Scan(&poisonLogged); err != nil {
		t.Fatal(err)
	}
	if len(then) != 1 || then[0] != 0 || poisonLogged != 0 {
		t.Errorf("when the good row was delivered the poison row was in the table %v times, logged %d; want it gone by then, never logged", then,
			poisonLogged)
	}
	if n := strings.Count(logs.String(), poison.String()); n != 1 || !strings.Contains(logs.String(), "level=ERROR") {
		t.Errorf("the poison row in the app's log %d times; want once, an ERROR: %s", n, logs.String())
	}
	awaitCompleted(t, w.pool, hook.ID)
	if got := r.requests(); len(got) != 1 || got[0].Header.Get("X-Nerve-Delivery") != good.String() {
		t.Errorf("sent %d requests; want the good row's alone", len(got))
	}
}

// A delivery that a step of nerve's own fails on for the tenth time is given up, and its webhook's owner sees so
// (M8 design 3.7, M8 P2d spec R12): the pending row alice's rename left, nine errors on it already, cannot be
// rendered, a table its rendering reads being away; it is gone, nothing sent, and alice's log of the webhook has a
// row of it that says nerve gave it up and after how many tries, as the contract has it. The table back, the next
// delivery goes out: the chain went on.
func TestWebhookADeliveryNerveCannotMakeIsInTheLog(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	item := w.newWorkItem(t)
	r := newReceiver(t, answers(http.StatusOK, ""))
	hook := w.hookTo(t, "acme", `"issue":true`, r)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := w.pool.Exec(pgtest.Soon(t), sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec("ALTER TABLE issue_labels RENAME TO issue_labels_away")
	now := time.Now()
	id := insertPending(t, w.pool, hook.ID, item, w.ids["alice"], "issue.updated", now, now)
	exec("UPDATE webhook_deliveries SET errors = 9 WHERE id = $1", id)
	startChain(t, w.pool, hook.ID)
	awaitCompleted(t, w.pool, hook.ID)
	exec("ALTER TABLE issue_labels_away RENAME TO issue_labels")

	var page struct {
		Data []struct {
			DeliveryID     uuid.UUID         `json:"delivery_id"`
			EventType      string            `json:"event_type"`
			Attempt        int               `json:"attempt"`
			RequestURL     string            `json:"request_url"`
			RequestHeaders map[string]string `json:"request_headers"`
			RequestBody    string            `json:"request_body"`
			ErrorKind      *string           `json:"error_kind"`
			GivenUpAfter   *int              `json:"given_up_after"`
		} `json:"data"`
	}
	decodeAnswer(t, w.send(t, "alice", http.MethodGet, hookPath(hook.ID)+"/deliveries", "", http.StatusOK), &page)
	if len(page.Data) != 1 || len(r.requests()) != 0 {
		t.Fatalf("logged %+v, sent %d; want one row, nothing sent", page.Data, len(r.requests()))
	}
	if got := page.Data[0]; got.DeliveryID != id || got.EventType != "issue.updated" || got.Attempt != 1 || got.RequestURL != hook.URL ||
		got.RequestHeaders != nil || got.RequestBody != "" || got.ErrorKind == nil || *got.ErrorKind != "internal" || got.GivenUpAfter == nil ||
		*got.GivenUpAfter != 10 {
		t.Errorf("logged %+v; want the delivery given up after 10 tries, no headers and no body", got)
	}

	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"After"}`, http.StatusOK)
	if next := r.await(t, 1)[0]; next.Header.Get("X-Nerve-Delivery") == id.String() {
		t.Error("the delivery given up was sent; want the next write's")
	}
}
