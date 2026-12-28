package postgresadapter_test

import (
	"context"
	"math"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// headers are the five request headers a delivery sends (M8 P2c spec
// §2.10), as its log keeps them.
var headers = map[string]string{"Content-Type": "application/json", "User-Agent": "Nerve-Webhook/0.1.0", "X-Nerve-Event": "issue.updated",
	"X-Nerve-Delivery": "0199a2b4-0000-7000-8000-0000000000d1", "X-Nerve-Signature": "t=1767225600,v1=" + strings.Repeat("ab", 32)}

// logOf is the log row numbered n of the webhook hookID rendered for
// owner at at, answered status with body.
func logOf(n int, hookID, owner uuid.UUID, at time.Time, status int, body string) app.DeliveryLog {
	request, truncated := domain.LogRequestBody([]byte(`{"type":"issue.updated"}`))
	return app.DeliveryLog{ID: numberedID(1000 + n), WebhookID: hookID, OwnerID: owner, DeliveryID: numberedID(2000 + n), EventID: numberedID(3000 + n),
		EventType: "issue.updated", Attempt: 1, RequestURL: "https://hooks.example/1", RequestHeaders: headers, RequestBody: request,
		RequestTruncated: truncated, ResponseStatus: &status, ResponseBody: &body, DurationMS: 120, CreatedAt: at}
}

// insertLogs stores each of ls through the store.
func insertLogs(t *testing.T, s *postgresadapter.Store, ls ...app.DeliveryLog) {
	t.Helper()
	for _, l := range ls {
		if err := s.InsertLog(context.Background(), l); err != nil {
			t.Fatalf("insert log %s: %v", l.ID, err)
		}
	}
}

// deref is *p, or nil.
func deref(p *int) any {
	if p == nil {
		return nil
	}
	return *p
}

// logIDs are the ids of ls, in order.
func logIDs(ls []app.DeliveryLog) []uuid.UUID {
	out := make([]uuid.UUID, len(ls))
	for i, l := range ls {
		out[i] = l.ID
	}
	return out
}

// InsertLog stores whatever the receiver answered once the domain
// normalized it (M8 P2c spec §2.5, §2.7, R15): any status net/http hands
// back, 0, 99, 600 and 999 too, each a failure the log still keeps; a body
// with NUL, with a byte that is not UTF-8, or cut in a character at its
// 4096th byte; the three kinds of error with no status and no body; and a
// request's body cut at 64 KiB; and a delivery given up, with no headers and
// after how many tries. Every column reads back as written, newest first.
func TestInsertLogKeepsWhatTheReceiverAnswered(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	h := hook(1, w.workspace, w.owner, now)
	insertHooks(t, s, h)
	bodies := []string{
		domain.LogResponseBody([]byte("ok\x00done")),
		domain.LogResponseBody([]byte("bad \xff\xfe byte")),
		domain.LogResponseBody(append([]byte(strings.Repeat("x", 4095)), "界"...)),
		domain.LogResponseBody([]byte(strings.Repeat("\x00", 5000))),
		domain.LogResponseBody(nil),
		domain.LogResponseBody([]byte(`{"ok":true}`)),
	}
	var logs []app.DeliveryLog
	for i, status := range []int{0, 99, 600, 999, 200, 503} {
		logs = append(logs, logOf(i, h.ID, w.owner, now.Add(-time.Duration(i)*time.Minute), status, bodies[i]))
	}
	for i, kind := range []app.ErrorKind{app.ErrorTimeout, app.ErrorUnreachable, app.ErrorBlocked} {
		l := logOf(10+i, h.ID, w.owner, now.Add(-time.Duration(10+i)*time.Minute), 0, "")
		l.ResponseStatus, l.ResponseBody, l.ErrorKind, l.Attempt, l.DurationMS = nil, nil, kind, 6, 10000
		logs = append(logs, l)
	}
	givenUp := logOf(20, h.ID, w.owner, now.Add(-20*time.Minute), 0, "")
	givenUp.RequestHeaders, givenUp.RequestBody, givenUp.ResponseStatus, givenUp.ResponseBody, givenUp.DurationMS = nil, "", nil, nil, 0
	givenUp.ErrorKind, givenUp.GivenUpAfter = app.ErrorInternal, 10
	logs = append(logs, givenUp)
	long, truncated := domain.LogRequestBody([]byte(`{"data":"` + strings.Repeat("界", 30000) + `"}`))
	logs[4].RequestBody, logs[4].RequestTruncated = long, truncated
	if !truncated || len(long) > 65536 {
		t.Fatalf("the long request's body: %d bytes, truncated %v; want cut within 64 KiB", len(long), truncated)
	}
	for _, l := range logs {
		if err := s.InsertLog(ctx, l); err != nil {
			t.Errorf("status %v, error %q: %v; want it logged", deref(l.ResponseStatus), l.ErrorKind, err)
		}
	}
	if t.Failed() {
		return
	}
	got, err := s.ListLogs(ctx, h.ID, w.owner, nil, 100)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, logs) {
		t.Errorf("the logs read back =\n%+v\nwant\n%+v", got, logs)
	}
	var bytes []int
	if err := pool.QueryRow(ctx, "SELECT array_agg(octet_length(response_body) ORDER BY created_at DESC) FILTER (WHERE response_body IS NOT NULL) FROM webhook_logs").
		Scan(&bytes); err != nil || !slices.Equal(bytes, []int{len(bodies[0]), len(bodies[1]), 4095, 4095, 0, 11}) {
		t.Errorf("the bodies' bytes = %v, %v; want %d, %d, 4095, 4095, 0, 11", bytes, err, len(bodies[0]), len(bodies[1]))
	}
}

// ListLogs answers a webhook's rows rendered for one owner alone, newest
// first and then by id descending, a page at a time from its cursor (M8
// design 3.7, M8 P2c spec §2.7): the pages neither repeat nor skip a row,
// rows of one moment too; another owner's rows of the webhook and the
// owner's rows of another webhook never come.
func TestListLogsGivesTheOwnersRowsAPageAtATime(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	a, b := hook(1, w.workspace, w.owner, now), hook(2, w.workspace, w.owner, now)
	insertHooks(t, s, a, b)
	var mine []app.DeliveryLog
	for n, minutes := range []int{1, 2, 2, 2, 3, 4, 4} {
		mine = append(mine, logOf(n, a.ID, w.owner, now.Add(-time.Duration(minutes)*time.Minute), 200, ""))
	}
	insertLogs(t, s, mine...)
	insertLogs(t, s, logOf(20, a.ID, w.deleter, now, 200, ""), logOf(21, a.ID, w.deleter, now.Add(-3*time.Minute), 200, ""),
		logOf(22, b.ID, w.owner, now, 200, ""))
	slices.SortFunc(mine, func(x, y app.DeliveryLog) int {
		if c := y.CreatedAt.Compare(x.CreatedAt); c != 0 {
			return c
		}
		return strings.Compare(y.ID.String(), x.ID.String())
	})
	var pages [][]uuid.UUID
	var after *app.LogCursor
	for {
		page, err := s.ListLogs(ctx, a.ID, w.owner, after, 3)
		if err != nil {
			t.Fatal(err)
		}
		pages = append(pages, logIDs(page))
		if len(page) < 3 {
			break
		}
		last := page[len(page)-1]
		after = &app.LogCursor{CreatedAt: last.CreatedAt, ID: last.ID}
	}
	want := logIDs(mine)
	if got := slices.Concat(pages...); !slices.Equal(got, want) || len(pages) != 3 {
		t.Errorf("pages = %v; want %v in pages of 3", pages, want)
	}
	if other, err := s.ListLogs(ctx, a.ID, w.deleter, nil, 100); err != nil || !slices.Equal(logIDs(other), []uuid.UUID{numberedID(1020), numberedID(1021)}) {
		t.Errorf("the other owner's = %v, %v; want his two", logIDs(other), err)
	}
}

// ExpireLogs deletes, in one statement committed on its own, at most
// batch of the rows created before the bound, the oldest first (M8 P2c
// spec §2.7): one at the bound and newer ones stay; a row another
// transaction holds is passed over, not waited for, and goes in a later
// run. A batch out of range is refused.
func TestExpireLogsDeletesABatchOfTheRowsBeforeTheBound(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	h := hook(1, w.workspace, w.owner, now)
	insertHooks(t, s, h)
	bound := now.Add(-720 * time.Hour)
	for n, at := range []time.Time{bound.Add(-48 * time.Hour), bound.Add(-time.Hour), bound.Add(-time.Microsecond), bound.Add(-2 * time.Hour),
		bound, bound.Add(time.Microsecond), now} {
		insertLogs(t, s, logOf(n, h.ID, w.owner, at, 200, ""))
	}
	left := func() []uuid.UUID {
		t.Helper()
		var ids []uuid.UUID
		if err := pool.QueryRow(ctx, "SELECT coalesce(array_agg(id ORDER BY id), '{}') FROM webhook_logs").Scan(&ids); err != nil {
			t.Fatal(err)
		}
		return ids
	}
	expire := func(batch int) int {
		t.Helper()
		n, err := s.ExpireLogs(ctx, bound, batch)
		if err != nil {
			t.Fatal(err)
		}
		return n
	}
	if n := expire(2); n != 2 || !slices.Equal(left(), []uuid.UUID{numberedID(1001), numberedID(1002), numberedID(1004), numberedID(1005), numberedID(1006)}) {
		t.Fatalf("first batch of 2: deleted %d, left %v; want the two oldest gone", n, left())
	}

	holder, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = holder.Rollback(ctx) }()
	if _, err := holder.Exec(ctx, "SELECT 1 FROM webhook_logs WHERE id = $1 FOR UPDATE", numberedID(1002)); err != nil {
		t.Fatal(err)
	}
	waited, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	n, err := s.ExpireLogs(waited, bound, 10)
	if err != nil || n != 1 || !slices.Equal(left(), []uuid.UUID{numberedID(1002), numberedID(1004), numberedID(1005), numberedID(1006)}) {
		t.Fatalf("with a row held: deleted %d, %v, left %v; want the free one gone, the held one passed over", n, err, left())
	}
	if err := holder.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	if n := expire(10); n != 1 || !slices.Equal(left(), []uuid.UUID{numberedID(1004), numberedID(1005), numberedID(1006)}) {
		t.Fatalf("once released: deleted %d, left %v; want the one passed over gone, those at and after the bound left", n, left())
	}
	for _, batch := range []int{0, -1, math.MaxInt32 + 1} {
		if _, err := s.ExpireLogs(ctx, bound, batch); err == nil {
			t.Errorf("a batch of %d accepted", batch)
		}
	}
}

// A batch deletes at most its size whatever plan the planner picks (M8
// P2c spec §2.7, M7-M8-05): here one kept from hashing, merging,
// materializing, sorting and index scans on every connection of the
// store's pool, which would run a locking subquery joined to the table
// again for each of its rows (a nested loop semi join, t7-probe-expire-plan),
// each run locking the next rows past those the statement already deleted.
// The rows lie oldest first, so each next one is still ahead of the
// table's scan. The MATERIALIZED CTE is read once.
func TestExpireLogsDeletesAtMostItsBatchWhateverThePlan(t *testing.T) {
	url := pgtest.NewDatabase(t)
	pool, err := postgres.NewPool(context.Background(), config.DatabaseConfig{URL: url, MaxConns: 4})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	s := postgresadapter.New(pool)
	w := newWorld(t, pool)
	h := hook(1, w.workspace, w.owner, now)
	insertHooks(t, s, h)
	bound := now.Add(-720 * time.Hour)
	for n := range 7 {
		insertLogs(t, s, logOf(n, h.ID, w.owner, bound.Add(-time.Duration(7-n)*time.Hour), 200, ""))
	}
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	for _, setting := range []string{"enable_hashagg", "enable_hashjoin", "enable_mergejoin", "enable_material", "enable_sort", "enable_indexscan",
		"enable_bitmapscan"} {
		cfg.ConnConfig.RuntimeParams[setting] = "off"
	}
	rescanning, err := pgxpool.NewWithConfig(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(rescanning.Close)
	deleted, err := postgresadapter.New(rescanning).ExpireLogs(context.Background(), bound, 2)
	if err != nil {
		t.Fatal(err)
	}
	var left int
	if err := pool.QueryRow(context.Background(), "SELECT count(*) FROM webhook_logs").Scan(&left); err != nil {
		t.Fatal(err)
	}
	if deleted != 2 || left != 5 {
		t.Fatalf("a batch of 2 under a rescanning plan deleted %d, left %d; want 2 and 5", deleted, left)
	}
}
