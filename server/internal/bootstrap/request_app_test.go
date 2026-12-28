package bootstrap

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// Select only among the 200 HTTP requests in this burst, before inspecting
// their blockers. A worker waiting on the same project cannot supply a PID.
func requestBurstBlocked(t *testing.T, pool *pgxpool.Pool, probes []*requestProbe, holder uint32) {
	t.Helper()
	var selected *requestProbe
	requestEventuallyWithin(t, "one identified burst request waiting", 5*time.Second, func(ctx context.Context) bool {
		for _, p := range probes {
			pid, seq := p.snapshot()
			if pid == 0 {
				continue
			}
			var waits bool
			if err := pool.QueryRow(ctx, `SELECT coalesce(wait_event_type='Lock',false) FROM pg_stat_activity WHERE pid=$1`, pid).Scan(&waits); err != nil {
				t.Fatal(err)
			}
			after, afterSeq := p.snapshot()
			if waits && pid == after && seq == afterSeq {
				selected = p
				return true
			}
		}
		return false
	})
	requestBlocked(t, pool, selected, holder, "projects")
}

// The live HTTP request uses the app's JWT authentication, shared pool, gate
// and workers. Its identity must not be supplied by another row waiter.
func TestFullAppRequestProbe(t *testing.T) {
	t.Parallel()
	w := newObservedIssueWorld(t)
	item := w.newWorkItem(t)
	held := holding(t, w.pool, "SELECT 1 FROM projects WHERE id=$1 FOR UPDATE", w.web)
	jobProbe, collectJob := observedTrim(t, w.requests.appPool, func() { requestRelease(t, held) })
	jobPID := requestBlocked(t, w.pool, jobProbe, held.Conn().PgConn().PID(), "projects")

	req := newRequest(t, http.MethodPatch, w.base+"/api/v0/issues/"+item.String(), w.tokens["alice"], []byte(`{"name":"Observed"}`))
	probe := w.observe(req)
	ch := sendInBackground(req)
	defer requestRelease(t, held)
	requestPID := requestBlocked(t, w.pool, probe, held.Conn().PgConn().PID(), "projects")
	if requestPID == jobPID {
		t.Fatal("HTTP request inherited trim identity")
	}
	requestRelease(t, held)
	collectJob()
	a := receiveWithin(t, ch, 5*time.Second, "observed HTTP patch")
	if a.err != nil || a.res.StatusCode != 200 {
		t.Fatalf("HTTP response=%+v", a)
	}
	w.contract.CheckResponse(t, req, a.res)
	if a.res.Header.Get(httpserver.HeaderRequestID) != probe.id || probe.pid.Load() != 0 {
		t.Fatal("request ID response or query lifecycle mismatch")
	}
}

func TestRequestPoolPreservesProductionConfiguration(t *testing.T) {
	t.Parallel()
	cfg := config.DatabaseConfig{URL: pgtest.NewDatabase(t), MaxConns: 10}
	r := &requestQueries{}
	pool, err := r.pool(t.Context(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	pc := pool.Config()
	if pc.MaxConns != 10 || pc.ConnConfig.RuntimeParams["jit"] != "off" || pc.ConnConfig.RuntimeParams["plan_cache_mode"] != "force_custom_plan" || pc.AfterConnect == nil || pc.ConnConfig.Tracer == nil {
		t.Fatal("observed pool lost production configuration")
	}
	conn, err := pool.Acquire(pgtest.Soon(t))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Release()
	if _, err := conn.Exec(pgtest.Soon(t), "SET timezone='America/New_York'"); err != nil {
		t.Fatal(err)
	}
	var stamp time.Time
	if err := conn.QueryRow(pgtest.Soon(t), "SELECT '2020-01-01T00:00:00Z'::timestamptz").Scan(&stamp); err != nil || stamp.Location() != time.UTC {
		t.Fatalf("UTC codec=%v location=%v err=%v", stamp, stamp.Location(), err)
	}
}
