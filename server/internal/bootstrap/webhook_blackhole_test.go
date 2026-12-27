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

	webhookpg "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres"
	webhookriver "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/river"
	webhookapp "github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// ownPlaceLimit is how soon another webhook's delivery arrives once its write is made while a black hole holds its own
// webhook's chain (M8 P2c spec §2.12, M8 P2d spec R5): the other chain is fetched from the webhook queue, polled every
// 200 ms, to a worker the black hole's chain does not hold, far below the 10 s the black hole holds its own, with a
// slower runner's margin.
const ownPlaceLimit = 2 * time.Second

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

// seedPending inserts n pending rows of the webhook hook, each an issue.updated of the work item item by actor without a
// change, at the test process's now and due then (re-107 m13 ①), in a transaction of its own, beside any write; then,
// in it, as the subscriber does, starts the webhook's chain unless it has one and enqueues the drain of the chain it
// started (M8 P2d spec §2.8, re-107 I8 ②). The app, if any, drains it. It answers the chain started, the zero one when
// the webhook had a chain.
func seedPending(t *testing.T, pool *pgxpool.Pool, hook, item, actor uuid.UUID, n int) webhookapp.Chain {
	t.Helper()
	client, err := jobs.NewInserter(pool, nil)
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

// ① (M8 design 3.3, M8 P2c spec §2.12, M8 P2d spec R2, R5): a webhook of acme whose receiver is a black hole is due
// five deliveries, five renamings of Web; its chain holds the first in flight, the others pending behind it. alice's
// other webhook of acme is delivered her PATCH of a work item within ownPlaceLimit: the black hole holds one of the
// webhook queue's workers alone. While the black hole's request is in flight the app holds no transaction nor its
// connection (`D:128`, re-106 m18 ②): sampled again and again, no backend of the database is idle in a transaction for
// 250 ms or more, which a request made in a transaction would be. The app's pool reads fewer connections out than it
// has at least once: that guards the pool not drained while the request is in flight, not one connection held, which
// River's own fetches and listener blur. Post gives the black hole's first attempt up after its 10 s, logged as a
// timeout, and its row waits to be tried again: the one cell that waits for it. The world relinks every second
// (webhook.relink_interval), as one whose deliveries are retried.
func TestWebhookABlackHoleHoldsOneWorkerAlone(t *testing.T) {
	alone(t, timesItself)
	dbURL := pgtest.NewDatabase(t)
	cfg := testConfig(t, dbURL, false)
	cfg.Webhook.RelinkInterval = time.Second
	a := buildApp(t, cfg, migrations.FS())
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
	pending := queuedRows(t, w.pool, held.ID)
	if l := logs[0]; l.Attempt != 1 || l.ErrorKind == nil || *l.ErrorKind != "timeout" ||
		!slices.ContainsFunc(pending, func(r queuedRow) bool { return r.ID == l.DeliveryID && r.Attempts == 1 }) {
		t.Errorf("the black hole's first attempt logged %+v, its rows %+v; want a timeout, its row pending after one attempt", l, pending)
	}
	hole.close()
}
