package postgresadapter_test

import (
	"cmp"
	"context"
	"fmt"
	"math"
	"net/netip"
	"slices"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/audit/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/audit/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// now is the moment the cases' calls are around: the store reads no clock.
var now = time.Date(2026, 3, 2, 9, 0, 0, 0, time.UTC)

// statements records each statement a pool's connections send, with its
// arguments: the SQL a store's method runs, as generated.
type statements struct {
	mu   sync.Mutex
	sql  []string
	args [][]any
}

func (s *statements) TraceQueryStart(ctx context.Context, _ *pgx.Conn, d pgx.TraceQueryStartData) context.Context {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sql, s.args = append(s.sql, d.SQL), append(s.args, d.Args)
	return ctx
}

func (*statements) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

// last is the last statement sent and its arguments; count how many were.
func (s *statements) last(t *testing.T) (string, []any) {
	t.Helper()
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.sql) == 0 {
		t.Fatal("no statement sent")
	}
	return s.sql[len(s.sql)-1], s.args[len(s.args)-1]
}

func (s *statements) count() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return len(s.sql)
}

// open is a store over a pool of the database url that records its
// statements, each planner setting of off turned off.
func open(t *testing.T, url string, off ...string) (*postgresadapter.Store, *pgxpool.Pool, *statements) {
	t.Helper()
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	sent := &statements{}
	cfg.ConnConfig.Tracer = sent
	for _, setting := range off {
		cfg.ConnConfig.RuntimeParams[setting] = "off"
	}
	pool, err := pgxpool.NewWithConfig(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return postgresadapter.New(pool), pool, sent
}

func exec(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatal(err)
	}
}

func id(n int) uuid.UUID { return uuid.MustParse(fmt.Sprintf("0199a2b4-0000-7000-8000-%012x", n)) }

// call is the call numbered n of actor at at, by token, a session's when it
// is the zero id.
func call(n int, actor, token uuid.UUID, at time.Time) domain.Call {
	kind := domain.Session
	if token != uuid.Nil() {
		kind = domain.PAT
	}
	return domain.Call{ID: id(n), ActorID: actor, Kind: kind, APITokenID: token, Method: "PATCH", Route: "/api/v0/me",
		Path: fmt.Sprintf("/api/v0/me/%d", n), Status: 200 + n%300, DurationMS: n % 50, IP: netip.MustParseAddr("192.0.2.7"),
		UserAgent: "Mozilla/5.0 界", RequestID: fmt.Sprintf("req-%d", n), CreatedAt: at}
}

// lines are the calls one line each, their moments in UTC.
func lines(calls []domain.Call) []string {
	out := make([]string, len(calls))
	for i, c := range calls {
		out[i] = fmt.Sprintf("%v %v %s %v %s %s %s %d %d %v %q %s %s", c.ID, c.ActorID, c.Kind, c.APITokenID, c.Method, c.Route, c.Path,
			c.Status, c.DurationMS, c.IP, c.UserAgent, c.RequestID, c.CreatedAt.UTC().Format(time.RFC3339Nano))
	}
	return out
}

// newest are the calls newest first and then by id descending.
func newest(calls []domain.Call) []domain.Call {
	return slices.SortedFunc(slices.Values(calls), func(a, b domain.Call) int {
		return cmp.Or(b.CreatedAt.Compare(a.CreatedAt), b.ID.Compare(a.ID))
	})
}

// InsertCalls writes a batch in one statement, each column as given: a
// session's call with no token, a call without an address with no ip (M8
// P3a spec §2.4, re-109 o3). The same batch again is no error and adds
// nothing, as the retry of a batch whose first try committed (re-109 m5).
func TestInsertCallsWritesABatchInOneStatementOnce(t *testing.T) {
	s, pool, sent := open(t, pgtest.NewDatabase(t))
	ctx := context.Background()
	alice, token := id(1), id(2)
	batch := make([]domain.Call, 501)
	for n := range batch {
		batch[n] = call(1000+n, alice, uuid.Nil(), now.Add(time.Duration(n)*time.Millisecond))
		if n%3 == 0 {
			batch[n] = call(1000+n, alice, token, batch[n].CreatedAt)
		}
	}
	batch[7].IP, batch[8].IP = netip.Addr{}, netip.MustParseAddr("2001:db8::8")
	before := sent.count()
	if err := s.InsertCalls(ctx, batch); err != nil {
		t.Fatal(err)
	}
	if n := sent.count() - before; n != 1 {
		t.Errorf("a batch of 501 in %d statements, want 1", n)
	}
	got, err := s.ListCalls(ctx, alice, nil, nil, 600)
	if want := lines(newest(batch)); err != nil || !slices.Equal(lines(got), want) {
		t.Fatalf("read back %d calls, %v; want the 501 as written", len(got), err)
	}
	var tokenless, addressless int
	if err := pool.QueryRow(ctx, "SELECT count(*) FILTER (WHERE api_token_id IS NULL), count(*) FILTER (WHERE ip IS NULL) FROM api_activity_logs").
		Scan(&tokenless, &addressless); err != nil || tokenless != 334 || addressless != 1 {
		t.Errorf("%d rows with no token and %d with no ip, %v; want the 334 sessions' and one", tokenless, addressless, err)
	}
	var rows int
	if err := s.InsertCalls(ctx, batch); err != nil {
		t.Errorf("the batch again: %v; want no error", err)
	}
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM api_activity_logs").Scan(&rows); err != nil || rows != 501 {
		t.Errorf("after the batch again, %d rows, %v; want 501", rows, err)
	}
}

// A batch the table refuses fails whole, its error telling the violation by
// its message and SQLSTATE alone (M8 P3a whole-branch review, minor 1): the
// writer's WARN logs that text, and a CHECK violation's detail holds the
// failing row's values.
func TestInsertCallsTellAViolationWithoutTheRow(t *testing.T) {
	s, pool, _ := open(t, pgtest.NewDatabase(t))
	bad := call(1, id(1), id(2), now)
	bad.Kind = domain.Session // a session's call with a token's id
	err := s.InsertCalls(context.Background(), []domain.Call{call(2, id(1), uuid.Nil(), now), bad})
	want := `insert 2 api calls: new row for relation "api_activity_logs" violates check constraint "api_activity_logs_api_token_id_check" (SQLSTATE 23514)`
	var rows int
	if qerr := pool.QueryRow(context.Background(), "SELECT count(*) FROM api_activity_logs").Scan(&rows); err == nil || err.Error() != want || qerr != nil || rows != 0 {
		t.Errorf("a session's call with a token's id: %v, %d rows (%v); want %s, none", err, rows, qerr, want)
	}
}

// ListCalls reads up to limit of the actor's calls, newest first and then
// by id descending (two at one moment by their ids), after the cursor's
// row when there is one: page after page neither repeats nor skips one.
// Another account's never come. With a token, that token's calls of the
// actor only: another account's token answers none (M8 P3a spec §2.4, R12).
func TestListCallsReadsTheActorsOwnAPageAtATime(t *testing.T) {
	s, _, _ := open(t, pgtest.NewDatabase(t))
	ctx := context.Background()
	alice, bob, token, other, bobs := id(1), id(2), id(3), id(4), id(5)
	mine := []domain.Call{call(10, alice, uuid.Nil(), now.Add(-3*time.Hour)), call(11, alice, token, now.Add(-2*time.Hour)),
		call(13, alice, uuid.Nil(), now.Add(-time.Hour)), call(12, alice, token, now.Add(-time.Hour)),
		call(14, alice, other, now.Add(-30*time.Minute)), call(15, alice, token, now), call(16, alice, uuid.Nil(), now.Add(time.Minute))}
	theirs := []domain.Call{call(20, bob, uuid.Nil(), now.Add(-90*time.Minute)), call(21, bob, bobs, now.Add(2*time.Minute))}
	if err := s.InsertCalls(ctx, slices.Concat(mine, theirs)); err != nil {
		t.Fatal(err)
	}
	var pages [][]string
	var after *app.CallCursor
	for len(pages) < 5 {
		page, err := s.ListCalls(ctx, alice, nil, after, 3)
		if err != nil {
			t.Fatal(err)
		}
		pages = append(pages, lines(page))
		if len(page) < 3 {
			break
		}
		after = &app.CallCursor{CreatedAt: page[2].CreatedAt, ID: page[2].ID}
	}
	if got, want := slices.Concat(pages...), lines(newest(mine)); !slices.Equal(got, want) || len(pages) != 3 {
		t.Errorf("pages =\n%q\nwant\n%q in pages of 3", pages, want)
	}
	for _, c := range []struct {
		actor, token uuid.UUID
		want         []domain.Call
	}{{alice, token, []domain.Call{mine[5], mine[3], mine[1]}}, {alice, other, mine[4:5]}, {bob, bobs, theirs[1:]}, {bob, token, nil},
		{alice, bobs, nil}} {
		got, err := s.ListCalls(ctx, c.actor, &c.token, nil, 10)
		if err != nil || !slices.Equal(lines(got), lines(c.want)) {
			t.Errorf("%v's calls by token %v =\n%q, %v\nwant\n%q", c.actor, c.token, lines(got), err, lines(c.want))
		}
	}
}

// scans are what reads api_activity_logs in the plan under node: each scan
// node's type and the index it reads, if any.
func scans(node map[string]any) []string {
	var found []string
	if node["Relation Name"] == "api_activity_logs" || node["Index Name"] != nil {
		found = append(found, fmt.Sprint(node["Node Type"], " ", cmp.Or(node["Index Name"], any("-"))))
	}
	children, _ := node["Plans"].([]any)
	for _, c := range children {
		found = append(found, scans(c.(map[string]any))...)
	}
	return found
}

// A page reads an index, never the whole table (M8 P3a spec R7, re-110 m1,
// o7): EXPLAIN (FORMAT JSON) of the statement the store sends, after
// ANALYZE. One account's 20,000 calls, written in time order as the writer
// writes them, one in a hundred (about 1%) a token's. A token's page reads
// the partial index of the tokens' calls (an Index Scan or a Bitmap Index
// Scan of it): its predicate follows from api_token_id = $2, a strict
// operator, whatever the plan (re-110 o1). The whole page reads either
// ordered index, the planner's choice, which the log tells; no Seq Scan.
// 20,000 rows are within ANALYZE's sample of 30,000: the statistics are
// the whole table's, the same on each run (re-110 o2).
func TestListCallsReadByAnIndex(t *testing.T) {
	s, pool, sent := open(t, pgtest.NewDatabase(t))
	ctx := context.Background()
	alice, token := id(1), id(2)
	exec(t, pool, `INSERT INTO api_activity_logs (id, actor_id, credential_kind, api_token_id, method, route, path, status, duration_ms, ip,
			user_agent, request_id, created_at)
		SELECT gen_random_uuid(), $1, CASE WHEN n % 100 = 0 THEN 'pat' ELSE 'session' END, CASE WHEN n % 100 = 0 THEN $2::uuid END, 'PATCH',
			'/api/v0/me', '/api/v0/me', 200, 5, '192.0.2.7', 'Mozilla/5.0', 'req-' || n, $3::timestamptz + n * interval '1 second'
		FROM generate_series(1, 20000) AS n`, alice, token, now.Add(-24*time.Hour))
	exec(t, pool, "ANALYZE api_activity_logs")
	const partial = "api_activity_logs_actor_id_api_token_id_created_at_idx"
	for _, c := range []struct {
		name  string
		token *uuid.UUID
		rows  int
	}{{"the whole page", nil, 51}, {"a token's page", &token, 51}} {
		t.Run(c.name, func(t *testing.T) {
			page, err := s.ListCalls(ctx, alice, c.token, nil, 51)
			if err != nil || len(page) != c.rows {
				t.Fatalf("%d calls, %v; want %d", len(page), err, c.rows)
			}
			sql, args := sent.last(t)
			var plan []map[string]any
			if err := pool.QueryRow(ctx, "EXPLAIN (FORMAT JSON) "+sql, args...).Scan(&plan); err != nil {
				t.Fatal(err)
			}
			read := scans(plan[0]["Plan"].(map[string]any))
			t.Logf("EXPLAIN of %s reads %q", c.name, read)
			if len(read) == 0 || slices.ContainsFunc(read, func(s string) bool { return s == "Seq Scan -" }) {
				t.Errorf("%s reads %q; want an index, no Seq Scan", c.name, read)
			}
			if c.token != nil && !slices.Contains(read, "Index Scan "+partial) && !slices.Contains(read, "Bitmap Index Scan "+partial) {
				t.Errorf("%s reads %q; want %s", c.name, read, partial)
			}
		})
	}
}

// ExpireLogs deletes, in one statement, at most batch of the calls created
// before the bound, the oldest first (M8 P3a spec §2.4, R7): one at the
// bound and newer ones stay; a row another transaction holds is passed
// over, not waited for, and goes in a later run. A batch out of range is
// refused. A batch of 1000 is timed, for the README (re-109 m9 ②).
func TestExpireLogsDeletesABatchOfTheCallsBeforeTheBound(t *testing.T) {
	s, pool, _ := open(t, pgtest.NewDatabase(t))
	ctx := context.Background()
	bound := now.Add(-720 * time.Hour)
	var calls []domain.Call
	for n, at := range []time.Time{bound.Add(-48 * time.Hour), bound.Add(-time.Hour), bound.Add(-time.Microsecond), bound.Add(-2 * time.Hour),
		bound, bound.Add(time.Microsecond), now} {
		calls = append(calls, call(1000+n, id(1), uuid.Nil(), at))
	}
	if err := s.InsertCalls(ctx, calls); err != nil {
		t.Fatal(err)
	}
	left := func() []uuid.UUID {
		t.Helper()
		var ids []uuid.UUID
		if err := pool.QueryRow(ctx, "SELECT coalesce(array_agg(id ORDER BY id), '{}') FROM api_activity_logs").Scan(&ids); err != nil {
			t.Fatal(err)
		}
		return ids
	}
	if n, err := s.ExpireLogs(ctx, bound, 2); err != nil || n != 2 || !slices.Equal(left(), []uuid.UUID{id(1001), id(1002), id(1004), id(1005), id(1006)}) {
		t.Fatalf("first batch of 2: deleted %d, %v, left %v; want the two oldest gone", n, err, left())
	}
	holder, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = holder.Rollback(ctx) }()
	if _, err := holder.Exec(ctx, "SELECT 1 FROM api_activity_logs WHERE id = $1 FOR UPDATE", id(1002)); err != nil {
		t.Fatal(err)
	}
	waited, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if n, err := s.ExpireLogs(waited, bound, 10); err != nil || n != 1 || !slices.Equal(left(), []uuid.UUID{id(1002), id(1004), id(1005), id(1006)}) {
		t.Fatalf("with a row held: deleted %d, %v, left %v; want the free one gone, the held one passed over", n, err, left())
	}
	if err := holder.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	if n, err := s.ExpireLogs(ctx, bound, 10); err != nil || n != 1 || !slices.Equal(left(), []uuid.UUID{id(1004), id(1005), id(1006)}) {
		t.Fatalf("once released: deleted %d, %v, left %v; want the one passed over gone, those at and after the bound left", n, err, left())
	}
	for _, batch := range []int{0, -1, math.MaxInt32 + 1} {
		if _, err := s.ExpireLogs(ctx, bound, batch); err == nil {
			t.Errorf("a batch of %d accepted", batch)
		}
	}
	exec(t, pool, `INSERT INTO api_activity_logs (id, actor_id, credential_kind, method, route, path, status, duration_ms, user_agent, request_id,
			created_at)
		SELECT gen_random_uuid(), gen_random_uuid(), 'session', 'PATCH', '/api/v0/me', '/api/v0/me', 200, 5, 'Mozilla/5.0', 'req-' || n,
			$1::timestamptz - n * interval '1 second'
		FROM generate_series(1, 5000) AS n`, bound)
	start := time.Now()
	n, err := s.ExpireLogs(ctx, bound, 1000)
	t.Logf("a batch of 1000 of 5000 expired calls deleted in %v", time.Since(start))
	if err != nil || n != 1000 {
		t.Errorf("a batch of 1000: deleted %d, %v", n, err)
	}
}

// A batch deletes at most its size whatever plan the planner picks (M8
// P3a spec §2.4, M7-M8-05): here one kept from hashing, merging,
// materializing, sorting and index scans on every connection, which would
// run a locking subquery joined to the table again for each of its rows,
// each run locking the next rows past those the statement already
// deleted. The rows lie oldest first, so each next one is still ahead of
// the table's scan. The MATERIALIZED CTE is read once.
func TestExpireLogsDeletesAtMostItsBatchWhateverThePlan(t *testing.T) {
	url := pgtest.NewDatabase(t)
	s, pool, _ := open(t, url)
	bound := now.Add(-720 * time.Hour)
	var calls []domain.Call
	for n := range 7 {
		calls = append(calls, call(1000+n, id(1), uuid.Nil(), bound.Add(-time.Duration(7-n)*time.Hour)))
	}
	if err := s.InsertCalls(context.Background(), calls); err != nil {
		t.Fatal(err)
	}
	rescanning, _, _ := open(t, url, "enable_hashagg", "enable_hashjoin", "enable_mergejoin", "enable_material", "enable_sort",
		"enable_indexscan", "enable_bitmapscan")
	deleted, err := rescanning.ExpireLogs(context.Background(), bound, 2)
	if err != nil {
		t.Fatal(err)
	}
	var left int
	if err := pool.QueryRow(context.Background(), "SELECT count(*) FROM api_activity_logs").Scan(&left); err != nil {
		t.Fatal(err)
	}
	if deleted != 2 || left != 5 {
		t.Fatalf("a batch of 2 under a rescanning plan deleted %d, left %d; want 2 and 5", deleted, left)
	}
}
