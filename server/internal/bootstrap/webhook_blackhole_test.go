package bootstrap

import (
	"bufio"
	"context"
	"fmt"
	"net"
	"net/http"
	"slices"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	webhookriver "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/river"
	webhookdomain "github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// The limits of the black holes' cells (M8 P2c spec §2.12, re-106 I2 (d)). ① and ②'s are how soon another webhook's
// delivery arrives once its write is made. ②'s was measured three times with the workspace's layer and three times
// without (Task 12's Ruling in the ledger): 65–67 ms with, 9.88 s without; it is far above twice the slowest with,
// River's fetch cooldown of 100 ms and a slower runner's margin, and below the fastest without. ①'s is below the first
// snooze, 3 s, which a delivery refused its workspace's place waits. ③'s is no time the test measures but how far
// River put a waiting delivery off at its second snooze: above the first snooze's most, 3.6 s, with the moments
// between its fetch and its snooze, and below the second's least, 6 s.
const (
	ownPlaceLimit       = 2 * time.Second
	workspacePlaceLimit = 3 * time.Second
	backedOff           = 5 * time.Second
)

// blackHole is a receiver on a 127.0.0.1 literal (R18) that takes every connection and reads its request, keeping its
// headers, and never answers: a delivery to it holds its worker until Post gives up after 10 s. close shuts it and
// every connection it took, which ends the requests in flight at once; a cell closes it once it has asserted, so that
// the app's stop never waits for them (re-106 m10).
type blackHole struct {
	listener net.Listener
	mu       sync.Mutex
	conns    []net.Conn
	got      []received
}

func newBlackHole(t *testing.T) *blackHole {
	t.Helper()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	h := &blackHole{listener: listener}
	go func() {
		for {
			conn, err := listener.Accept()
			if err != nil {
				return
			}
			h.mu.Lock()
			h.conns = append(h.conns, conn)
			h.mu.Unlock()
			go h.read(conn)
		}
	}()
	t.Cleanup(h.close)
	return h
}

func (h *blackHole) read(conn net.Conn) {
	req, err := http.ReadRequest(bufio.NewReader(conn))
	if err != nil {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	h.got = append(h.got, received{Header: req.Header.Clone(), At: time.Now()})
}

func (h *blackHole) url(path string) string { return "http://" + h.listener.Addr().String() + path }

func (h *blackHole) close() {
	_ = h.listener.Close()
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, conn := range h.conns {
		_ = conn.Close()
	}
}

// await returns once the black hole holds n requests, failing the test when it does not within 15 s.
func (h *blackHole) await(t *testing.T, n int) {
	t.Helper()
	for deadline := time.Now().Add(15 * time.Second); ; time.Sleep(10 * time.Millisecond) {
		h.mu.Lock()
		got := len(h.got)
		h.mu.Unlock()
		if got >= n {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("the black hole took %d requests within 15s; want %d", got, n)
		}
	}
}

// issueUpdate is a delivery to the webhook hook of an issue.updated of the work item item in workspace by actor, as
// the subscriber enqueues one (M8 P2c spec §2.8), with no change.
func issueUpdate(hook, workspace, item, actor uuid.UUID) webhookriver.DeliverArgs {
	return webhookriver.DeliverArgs{DeliveryID: uuid.NewV7(), EventID: uuid.NewV7(), Type: "issue.updated", OccurredAt: time.Now(),
		WorkspaceID: workspace, ActorID: &actor, ResourceKind: webhookdomain.KindIssue, ResourceID: item, WebhookID: hook}
}

// enqueueDirectly inserts a webhook.deliver job of each of deliveries at once in a transaction of its own, beside any
// write, as the subscriber inserts them: in the webhook queue, at River's default priority, tried as testConfig tries
// them. The app works them.
func enqueueDirectly(t *testing.T, pool *pgxpool.Pool, deliveries ...webhookriver.DeliverArgs) {
	t.Helper()
	client, err := jobs.NewInserter(pool)
	if err != nil {
		t.Fatal(err)
	}
	params := make([]river.InsertManyParams, len(deliveries))
	for i, d := range deliveries {
		opts := d.InsertOpts()
		opts.MaxAttempts = testEnqueueing(t).MaxAttempts
		params[i] = river.InsertManyParams{Args: d, InsertOpts: &opts}
	}
	tx, err := pool.Begin(pgtest.Soon(t))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if err := client.InsertManyTx(pgtest.Soon(t), tx, params); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(pgtest.Soon(t)); err != nil {
		t.Fatal(err)
	}
}

// arrivedAfter makes write, then returns how long r took to be sent its first request since, failing the test when
// none came within r.await's 15 s. It logs the time, which the limits were measured by.
func arrivedAfter(t *testing.T, r *receiver, write func()) time.Duration {
	t.Helper()
	time.Sleep(insertNotifyGap)
	began := time.Now()
	write()
	took := r.await(t, 1)[0].At.Sub(began)
	t.Logf("the other webhook's delivery arrived %s after its write", took)
	return took
}

// arrivedWithin is arrivedAfter, failing the test when the request took more than limit.
func arrivedWithin(t *testing.T, r *receiver, limit time.Duration, write func()) {
	t.Helper()
	if took := arrivedAfter(t, r, write); took > limit {
		t.Errorf("the other webhook's delivery arrived %s after its write; want within %s", took, limit)
	}
}

// ① (M8 design 3.3, M8 P2c spec §2.12, R12): a webhook of acme whose receiver is a black hole is due five deliveries,
// five renamings of Web; its first holds its place, and the others snooze. alice's other webhook of acme is delivered
// her PATCH of a work item within ownPlaceLimit: the black hole holds one of the webhook queue's workers alone. While
// the black hole's request is in flight the app holds no transaction nor its connection (`D:128`, re-106 m18 ②):
// sampled again and again, no backend of the database is idle in a transaction for 250 ms or more, which a request
// made in a transaction would be. The app's pool reads fewer connections out than it has at least once: that guards
// the pool not drained while the request is in flight, not one connection held, which River's own fetches and
// listener blur. Post gives the black hole's first attempt up after its 10 s, logged as a timeout, and River tries it
// again: the one cell that waits for it.
func TestWebhookABlackHoleHoldsOneWorkerAlone(t *testing.T) {
	dbURL := pgtest.NewDatabase(t)
	a := buildApp(t, testConfig(t, dbURL, false), migrations.FS())
	w := prepareIssueWorld(t, issueWorld{contract: apitest.Load(t), base: runBuiltApp(t, a), pool: openPool(t, dbURL), tokens: map[string]string{},
		ids: map[string]uuid.UUID{}})
	waitForStartupRuns(t, w.pool)
	item := w.newWorkItem(t)
	hole, r := newBlackHole(t), newReceiver(t, answers(http.StatusOK, ""))
	held := w.newHook(t, "alice", "acme", fmt.Sprintf(`{"url":%q,"project":true}`, hole.url("/held")))
	w.hookTo(t, "acme", `"issue":true`, r)
	for n := range 5 {
		time.Sleep(insertNotifyGap)
		w.send(t, "alice", http.MethodPatch, "/api/v0/projects/"+w.web.String(), fmt.Sprintf(`{"name":"Web %d"}`, n), http.StatusOK)
	}
	hole.await(t, 1)
	arrivedWithin(t, r, ownPlaceLimit, func() {
		w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Elsewhere"}`, http.StatusOK)
	})

	idle, out := 0, []int32{}
	for range 20 {
		var n int
		if err := w.pool.QueryRow(pgtest.Soon(t), `SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()
			AND state LIKE 'idle in transaction%' AND state_change < clock_timestamp() - interval '250 milliseconds'`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		idle = max(idle, n)
		out = append(out, a.pool.Stat().AcquiredConns())
		time.Sleep(50 * time.Millisecond)
	}
	if limit := a.pool.Stat().MaxConns(); idle != 0 || slices.Min(out) >= limit {
		t.Errorf("while the black hole's request was in flight: %d backends idle in a transaction, the pool's out %v of %d; want none, "+
			"and the pool not drained: a reading below %d", idle, out, limit, limit)
	}
	logs := awaitLogs(t, w.pool, held.ID, 1)
	retried := hookJobs(t, w.pool, held.ID, 0)
	if l := logs[0]; l.Attempt != 1 || l.ErrorKind == nil || *l.ErrorKind != "timeout" ||
		!slices.ContainsFunc(retried, func(j hookJob) bool {
			return j.Delivery == l.DeliveryID && j.State != "completed" && j.State != "discarded"
		}) {
		t.Errorf("the black hole's first attempt logged %+v, its jobs %+v; want a timeout, tried again", l, retried)
	}
	hole.close()
}

// ② (re-106 I2 (a), (d)): five webhooks of acme, the test profile's most, all with a black hole for receiver, are due
// alice's PATCH of a work item of Web: four of the five workers of the webhook queue take theirs, the fifth's is
// refused acme's place and snoozes. A webhook of another workspace of hers, Beta, is delivered her PATCH of a work item
// there within workspacePlaceLimit: a workspace's deliveries in flight leave a worker to the others. It covers a backlog
// of five alone, not a large one fresh and due ahead of the other delivery, which then waits about 0.1 s per due job ÷
// the free workers (M8 P2c stage record §7, a known limit that M8 P2d replaces).
func TestWebhookAWorkspacesBlackHolesLeaveAWorkerToTheOthers(t *testing.T) {
	w := newIssueWorld(t)
	item := w.newWorkItem(t)
	hole := newBlackHole(t)
	for n := range 5 {
		w.newHook(t, "alice", "acme", fmt.Sprintf(`{"url":%q,"issue":true}`, hole.url(fmt.Sprintf("/%d", n))))
	}
	w.send(t, "alice", http.MethodPost, "/api/v0/workspaces", `{"name":"Beta","slug":"beta"}`, http.StatusCreated)
	elsewhere := w.newWorkItemIn(t, createdProject(t, w.contract, w.base, w.tokens["alice"], "beta", "Ops", "OPS"), `{"name":"There"}`)
	r := newReceiver(t, answers(http.StatusOK, ""))
	w.hookTo(t, "beta", `"issue":true`, r)
	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Held"}`, http.StatusOK)
	hole.await(t, 4)
	arrivedWithin(t, r, workspacePlaceLimit, func() {
		w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+elsewhere.String(), `{"name":"Delivered"}`, http.StatusOK)
	})
	hole.close()
}

// ③ (re-106 I2 (b), (d)): a webhook of acme whose receiver is a black hole has a backlog of 200 deliveries, inserted
// at once; the first holds its place, each of the others is refused it and snoozes, backing off by the snoozes River
// counts in its metadata. Once each but those in flight has snoozed twice, each waiting is put off at least backedOff
// past its last fetch (river_job's scheduled_at against its attempted_at, both River's): its second snooze, 6 s, is
// twice its first, so the backlog comes back ever more seldom, not every few seconds all at once. No moment of the
// test's is compared, so a slower runner changes nothing. alice's other webhook of acme is then delivered her renaming
// of Web; how soon is logged, not bounded: a bound would hold only while the write fell between one round's last
// refusal and the next round's first due jobs, a window a slower runner shifts. It shows the backoff, not that another
// webhook is spared a backlog that is due: a large one fresh ahead of it delays it (M8 P2c stage record §7, replaced in
// M8 P2d).
func TestWebhookABlackHolesBacklogLeavesTheQueueToTheOthers(t *testing.T) {
	w := newIssueWorld(t)
	item := w.newWorkItem(t)
	hole, r := newBlackHole(t), newReceiver(t, answers(http.StatusOK, ""))
	held := w.newHook(t, "alice", "acme", fmt.Sprintf(`{"url":%q,"issue":true}`, hole.url("/held")))
	w.hookTo(t, "acme", `"project":true`, r)
	backlog := make([]webhookriver.DeliverArgs, 200)
	for n := range backlog {
		backlog[n] = issueUpdate(held.ID, w.acme, item, w.ids["alice"])
	}
	enqueueDirectly(t, w.pool, backlog...)
	hole.await(t, 1)
	var waiting int
	var least float64
	for deadline := time.Now().Add(30 * time.Second); ; time.Sleep(50 * time.Millisecond) {
		var early int
		if err := w.pool.QueryRow(pgtest.Soon(t), `SELECT count(*) FILTER (WHERE coalesce((metadata->>'snoozes')::int, 0) < 2), count(*),
			coalesce(extract(epoch FROM min(scheduled_at - attempted_at)), 0)::float8 FROM river_job WHERE kind = 'webhook.deliver'
			AND args->>'webhook_id' = $1 AND attempt = 0`, held.ID.String()).Scan(&early, &waiting, &least); err != nil {
			t.Fatal(err)
		}
		if early == 0 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("%d of the backlog snoozed less than twice within 30s", early)
		}
	}
	put := time.Duration(least * float64(time.Second))
	t.Logf("%d of the backlog waiting, each snoozed twice, the least put off %s past its last fetch", waiting, put)
	if waiting == 0 || put < backedOff {
		t.Errorf("%d of the backlog waiting, the least put off %s past its last fetch; want some, each put off %s or more", waiting, put,
			backedOff)
	}
	arrivedAfter(t, r, func() {
		w.send(t, "alice", http.MethodPatch, "/api/v0/projects/"+w.web.String(), `{"name":"Delivered"}`, http.StatusOK)
	})
	hole.close()
}
