package bootstrap

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// run stops the call log's writer after HTTP has drained and before the
// jobs, and close closes the pool last (M8 P3a spec §2.8, R6): a session's
// PATCH /me in flight at shutdown, held in its handler by a row lock the
// test holds, is in the call log once run has returned, though the writer's
// tick is an hour away. The writer did not stop while HTTP drained, or the
// call would have come after it and been dropped, and it wrote its buffer
// as it stopped, while the pool was still open. newApp's tick is
// audit.FlushInterval, a second.
func TestRunWritesTheCallLogAfterHTTP(t *testing.T) {
	t.Parallel()
	var logs lockedBuffer
	url := pgtest.NewDatabase(t)
	cfg := testConfig(t, url, false)
	a := buildAppLogging(t, cfg, migrations.FS(), slog.New(slog.NewTextHandler(&logs, nil)))
	if a.callFlushEvery != time.Second {
		t.Errorf("newApp ticks the call log's writer every %s, want 1s", a.callFlushEvery)
	}
	a.callFlushEvery = time.Hour // only the stop writes the buffer
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- a.run(ctx) }()
	waitForLog := func(want string) {
		t.Helper()
		for deadline := time.Now().Add(10 * time.Second); !strings.Contains(logs.String(), want); time.Sleep(10 * time.Millisecond) {
			if time.Now().After(deadline) {
				t.Fatalf("logs lack %s:\n%s", want, logs.String())
			}
		}
	}
	waitForLog(`msg="jobs started"`)
	waitForLog(`msg="http server listening"`)
	addr, err := os.ReadFile(cfg.Server.AddrFile)
	if err != nil {
		t.Fatal(err)
	}
	base := "http://" + string(addr)
	tokens := registerAccount(t, apitest.Load(t), base, "stop@example.com")
	pool := openPool(t, url)
	holder, err := pool.Begin(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = holder.Rollback(context.Background()) }()
	if _, err := holder.Exec(context.Background(), "SELECT 1 FROM users WHERE email = 'stop@example.com' FOR UPDATE"); err != nil {
		t.Fatal(err)
	}
	const requestID = "call-log-at-shutdown"
	req := newRequest(t, http.MethodPatch, base+"/api/v0/me", tokens.AccessToken, []byte(`{"first_name":"Ann"}`))
	req.Header.Set(httpserver.HeaderRequestID, requestID)
	answered := make(chan int, 1)
	go func() {
		res, err := client.Do(req)
		if err != nil {
			answered <- 0
			return
		}
		_ = res.Body.Close()
		answered <- res.StatusCode
	}()
	// The write is in flight: its credential lock waits on stop's row.
	pgtest.WaitForStatementLockWaitOn(t, pool, "users", 5*time.Second, "LockUserForCredentials")

	cancel()
	waitForLog(`msg="http server shutting down"`)
	time.Sleep(time.Second) // the writer would stop meanwhile if it did not wait for HTTP
	stoppedEarly := strings.Contains(logs.String(), `msg="api call log stopped"`)
	if err := holder.Rollback(context.Background()); err != nil {
		t.Fatal(err)
	}
	status := receiveWithin(t, answered, 10*time.Second, "answer to PATCH /me")
	if err := receiveWithin(t, done, 10*time.Second, "return from run"); err != nil {
		t.Fatalf("run() = %v", err)
	}
	a.close() // buildAppLogging's close at the end of the test then does nothing

	var rows, stored int
	var method, route, kind string
	if err := pool.QueryRow(context.Background(), `SELECT count(*) OVER (), method, route, status, credential_kind FROM api_activity_logs
		WHERE request_id = $1`, requestID).Scan(&rows, &method, &route, &stored, &kind); err != nil {
		t.Errorf("the call log's row of the write in flight: %v; want it written at the writer's stop", err)
	} else if rows != 1 || method != http.MethodPatch || route != "/api/v0/me" || stored != status || kind != "session" {
		t.Errorf("rows %d: %s %s %d %s; want one, PATCH /api/v0/me %d session", rows, method, route, stored, kind, status)
	}
	out := logs.String()
	order := []string{`msg="http server stopped"`, `msg="api call log stopped"`, `msg="jobs stopped"`, `msg="database pool closed"`}
	inOrder := true
	for i, at := 0, -1; i < len(order); i++ {
		next := strings.Index(out, order[i])
		inOrder = inOrder && next > at
		at = next
	}
	if stoppedEarly || status != http.StatusOK || !inOrder {
		t.Errorf("the writer stopped while HTTP drained: %v; PATCH /me %d; want the writer stopped after HTTP, 200, and the logs in the order %v:\n%s",
			stoppedEarly, status, order, out)
	}
}

// run's stop of the call log's writer keeps to callLogStopTimeout, 5 s, the
// call log's part of the 41 s a shutdown takes at worst (M8 P3a spec R6;
// whole-branch review, minor 4): a session's PATCH /me waits in the buffer,
// the tick an hour away, and the test's transaction holds api_activity_logs
// in ACCESS EXCLUSIVE mode, so the writer's last INSERT waits on it. With
// the bound at 300 ms, the writer has stopped within 2 s of ctx's end: the
// INSERT cancelled at the bound and not tried again, its call told dropped
// in the WARN before api call log stopped, and the jobs stopped after. With
// no bound, the INSERT's own 2 s and its retry's hold the stop about 4 s.
func TestRunStopsTheCallLogWithinItsBound(t *testing.T) {
	alone(t, timesItself)
	var logs lockedBuffer
	url := pgtest.NewDatabase(t)
	cfg := testConfig(t, url, false)
	a := buildAppLogging(t, cfg, migrations.FS(), slog.New(slog.NewTextHandler(&logs, nil)))
	if a.callLogStopTimeout != 5*time.Second {
		t.Errorf("newApp bounds the call log's stop by %s, want 5s", a.callLogStopTimeout)
	}
	a.callLogStopTimeout, a.callFlushEvery = 300*time.Millisecond, time.Hour
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- a.run(ctx) }()
	waitForLog := func(want string) {
		t.Helper()
		for deadline := time.Now().Add(10 * time.Second); !strings.Contains(logs.String(), want); time.Sleep(10 * time.Millisecond) {
			if time.Now().After(deadline) {
				t.Fatalf("logs lack %s:\n%s", want, logs.String())
			}
		}
	}
	waitForLog(`msg="jobs started"`)
	waitForLog(`msg="http server listening"`)
	addr, err := os.ReadFile(cfg.Server.AddrFile)
	if err != nil {
		t.Fatal(err)
	}
	base := "http://" + string(addr)
	tokens := registerAccount(t, apitest.Load(t), base, "bound@example.com")
	req := newRequest(t, http.MethodPatch, base+"/api/v0/me", tokens.AccessToken, []byte(`{"first_name":"Ann"}`))
	if res, out := send(t, req); res.StatusCode != http.StatusOK {
		t.Fatalf("PATCH /me = %d %s", res.StatusCode, out)
	}
	pool := openPool(t, url)
	// The expiry at start deletes from the table too: done before the lock.
	waitForCompletedKinds(t, pool, map[string]int{expireLogsKind: 1}, &logs)
	holder, err := pool.Begin(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = holder.Rollback(context.Background()) }()
	if _, err := holder.Exec(context.Background(), "LOCK TABLE api_activity_logs IN ACCESS EXCLUSIVE MODE"); err != nil {
		t.Fatal(err)
	}

	cancel()
	stopping := time.Now()
	waitForLog(`msg="api call log stopped"`)
	took := time.Since(stopping)
	t.Logf("the writer stopped %s after ctx's end", took)
	if err := holder.Rollback(context.Background()); err != nil {
		t.Fatal(err)
	}
	if err := receiveWithin(t, done, 10*time.Second, "return from run"); err != nil {
		t.Fatalf("run() = %v", err)
	}
	out := logs.String()
	dropped := strings.Index(out, `msg="api call log dropped" buffer_full=0 write_failed=1`)
	stopped := strings.Index(out, `msg="api call log stopped"`)
	if took >= 2*time.Second || dropped < 0 || dropped > stopped || stopped > strings.Index(out, `msg="jobs stopped"`) {
		t.Errorf("the writer stopped %s after ctx's end; want within 2s, the call told dropped before api call log stopped, then the jobs:\n%s",
			took, out)
	}
}
