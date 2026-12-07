package postgresadapter_test

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// Opening chains, one connection (M8 P2d spec §2.5): StartChains, ReclaimChains and WakeChains, which webhooks they
// open, in what lock order and at most their batch; and the plans of the chains' statements. The helpers are
// chains_test.go's.

// StartChains opens a chain, a token of its own and a beat at now, for each webhook given without one, clearing its
// wake_at, and answers those with their workspaces; one with a chain keeps it (M8 P2d spec §2.5, R2). It locks in id
// order (R17): in EXPLAIN (FORMAT JSON) of its statement, under LockRows is an ascending sort by id or a forward scan of
// webhooks' primary key.
func TestStartChainsOpensOnlyThoseWithoutOneInIDOrder(t *testing.T) {
	s, pool, sent := newTracedStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	fresh, woken := hook(1, w.workspace, w.owner, now), hook(3, w.other, w.owner, now)
	insertHooks(t, s, fresh, woken)
	set(t, pool, woken.ID, "wake_at = updated_at")
	busy, token := withChain(t, s, w, 2)
	kept := chainOf(t, pool, busy)
	chains, err := s.StartChains(ctx, []uuid.UUID{woken.ID, busy, fresh.ID}, now.Add(time.Second))
	sql, args := sent.last(t)
	slices.SortFunc(chains, func(a, b app.Chain) int { return strings.Compare(a.WebhookID.String(), b.WebhookID.String()) })
	if err != nil || len(chains) != 2 || chains[0].WebhookID != fresh.ID || chains[0].WorkspaceID != w.workspace || chains[1].WebhookID != woken.ID ||
		chains[1].WorkspaceID != w.other || chains[0].ChainID == chains[1].ChainID || chains[0].ChainID == token || chainOf(t, pool, busy) != kept {
		t.Fatalf("opened %+v, %v; %s, was %s; want %v and %v with tokens of their own", chains, err, chainOf(t, pool, busy), kept, fresh.ID, woken.ID)
	}
	for _, c := range chains {
		if got := chainOf(t, pool, c.WebhookID); !strings.HasPrefix(got, "chain="+c.ChainID.String()+" beat=00:00:01 wake=- ") {
			t.Errorf("%v: %s", c.WebhookID, got)
		}
	}
	var plan []map[string]map[string]any
	if err := pool.QueryRow(ctx, "EXPLAIN (FORMAT JSON) "+sql, args...).Scan(&plan); err != nil {
		t.Fatal(err)
	}
	locked := lockRowsInput(plan[0]["Plan"])
	t.Logf("EXPLAIN (FORMAT JSON) of StartChains, under LockRows: %v", locked)
	sorted := locked["Node Type"] == "Sort" && regexp.MustCompile(`^\[(\w+\.)?id\]$`).MatchString(fmt.Sprint(locked["Sort Key"]))
	scanned := strings.HasPrefix(fmt.Sprint(locked["Node Type"]), "Index") && locked["Index Name"] == "webhooks_pkey" && locked["Scan Direction"] == "Forward"
	if !sorted && !scanned {
		t.Errorf("under LockRows: %v; want an ascending sort by id or a forward scan of webhooks_pkey", locked)
	}
}

// lockRowsInput is the node under the plan's LockRows.
func lockRowsInput(node map[string]any) map[string]any {
	children, _ := node["Plans"].([]any)
	if node["Node Type"] == "LockRows" {
		return children[0].(map[string]any)
	}
	for _, c := range children {
		if found := lockRowsInput(c.(map[string]any)); found != nil {
			return found
		}
	}
	return nil
}

// ReclaimChains gives the chains whose beat is before the cutoff, the oldest first, a new token and a beat at now; the
// old token then holds nothing (M8 P2d spec §2.5, R12). A chain that beat since and a webhook without one are left.
func TestReclaimChainsTakesOnlyExpiredLeasesUnderANewToken(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	oldest, oldestToken := withChain(t, s, w, 1)
	older, _ := withChain(t, s, w, 2)
	fresh, _ := withChain(t, s, w, 3)
	insertHooks(t, s, hook(4, w.workspace, w.owner, now))
	set(t, pool, oldest, "chain_beat_at = updated_at - interval '10 minutes'")
	set(t, pool, older, "chain_beat_at = updated_at - interval '5 minutes'")
	set(t, pool, fresh, "chain_beat_at = updated_at - interval '1 minute'")
	left := map[uuid.UUID]string{fresh: chainOf(t, pool, fresh), numberedID(4): chainOf(t, pool, numberedID(4))}
	first, err := s.ReclaimChains(ctx, now, now.Add(-2*time.Minute), 1)
	if err != nil || len(first) != 1 || first[0].WebhookID != oldest || first[0].WorkspaceID != w.workspace || first[0].ChainID == oldestToken ||
		!strings.HasPrefix(chainOf(t, pool, oldest), "chain="+first[0].ChainID.String()+" beat=00:00:00 wake=- ") {
		t.Fatalf("a batch of 1: %+v, %v; %s; want the oldest beat under a new token", first, err, chainOf(t, pool, oldest))
	}
	if rest, err := s.ReclaimChains(ctx, now, now.Add(-2*time.Minute), 10); err != nil || len(rest) != 1 || rest[0].WebhookID != older {
		t.Errorf("then: %+v, %v; want %v alone", rest, err, older)
	}
	for h, was := range left {
		if got := chainOf(t, pool, h); got != was {
			t.Errorf("%v: %s, was %s", h, got, was)
		}
	}
	insertPending(t, s, []app.PendingDelivery{pendingOf(1, oldest, w.owner, now)})
	beat, errBeat := s.Beat(ctx, oldest, oldestToken, now)
	_, state, errHead := s.Head(ctx, oldest, oldestToken, now)
	more, stale, errEnd := endIfIdle(s, pool, oldest, oldestToken)
	renewed, errRenewed := s.Beat(ctx, oldest, first[0].ChainID, now)
	if beat || state != app.HeadStale || more || !stale || !renewed || errors.Join(errBeat, errHead, errEnd, errRenewed) != nil {
		t.Errorf("the old token: Beat %v, Head %v, EndIfIdle more %v stale %v; the new one's Beat %v; %v", beat, state, more, stale, renewed,
			errors.Join(errBeat, errHead, errEnd, errRenewed))
	}
}

// WakeChains opens a chain for the webhooks without one whose wake_at is by now, the earliest first, clearing it (M8
// P2d spec §2.5, R11); one due later, one without a wake_at and one with a chain are left. The last never has a wake_at
// (webhooks_wake_at_check, 00058): lifted in this test's own database, the statement leaves it by its own condition.
func TestWakeChainsOpensOnlyDueWakesWithoutAChain(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	for n, wake := range []string{"- interval '1 second'", "- interval '3 seconds'", "+ interval '1 hour'", ""} {
		insertHooks(t, s, hook(n+1, w.workspace, w.owner, now))
		if wake != "" {
			set(t, pool, numberedID(n+1), "wake_at = updated_at "+wake)
		}
	}
	chained, _ := withChain(t, s, w, 5)
	exec(t, pool, "ALTER TABLE webhooks DROP CONSTRAINT webhooks_wake_at_check")
	set(t, pool, chained, "wake_at = updated_at - interval '5 seconds'")
	left := map[uuid.UUID]string{numberedID(3): chainOf(t, pool, numberedID(3)), numberedID(4): chainOf(t, pool, numberedID(4)), chained: chainOf(t, pool, chained)}
	first, err := s.WakeChains(ctx, now, 1)
	if err != nil || len(first) != 1 || first[0].WebhookID != numberedID(2) || first[0].WorkspaceID != w.workspace ||
		!strings.HasPrefix(chainOf(t, pool, numberedID(2)), "chain="+first[0].ChainID.String()+" beat=00:00:00 wake=- ") {
		t.Fatalf("a batch of 1: %+v, %v; %s; want the earliest", first, err, chainOf(t, pool, numberedID(2)))
	}
	if rest, err := s.WakeChains(ctx, now, 10); err != nil || len(rest) != 1 || rest[0].WebhookID != numberedID(1) {
		t.Errorf("then: %+v, %v; want %v alone", rest, err, numberedID(1))
	}
	for h, was := range left {
		if got := chainOf(t, pool, h); got != was {
			t.Errorf("%v: %s, was %s", h, got, was)
		}
	}
}

// WakeChains and ReclaimChains open at most their batch whatever plan the planner picks (M8 P2d spec §2.5, re-108 m4):
// here one kept from hashing, merging, materializing, sorting and index scans on every connection, under which a
// locking subquery joined to its table runs again for each of its rows, each run locking rows past those the statement
// wrote (M7-M8-05, TestExpireLogsDeletesAtMostItsBatchWhateverThePlan). The rows lie in the order they are taken; the
// MATERIALIZED CTE is read once.
func TestWakeAndReclaimOpenAtMostTheirBatchWhateverThePlan(t *testing.T) {
	url := pgtest.NewDatabase(t)
	pool, err := postgres.NewPool(context.Background(), config.DatabaseConfig{URL: url, MaxConns: 4})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	w := newWorld(t, pool)
	exec(t, pool, `INSERT INTO webhooks (id, workspace_id, url, secret_ciphertext, secret_key_id, owner_id, created_at, updated_at, wake_at, chain_id,
			chain_beat_at)
		SELECT gen_random_uuid(), $1, 'https://hooks.example/' || n, $2, $3, $4, $5, $5, CASE WHEN n <= 7 THEN $5::timestamptz - (8 - n) * interval '1 second' END,
			CASE WHEN n > 7 THEN gen_random_uuid() END, CASE WHEN n > 7 THEN $5::timestamptz - (15 - n) * interval '1 hour' END
		FROM generate_series(1, 14) AS n ORDER BY n`, w.workspace, sealed, keyID, w.owner, now)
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
	s := postgresadapter.New(rescanning)
	beats := func(at time.Time) (n int) {
		if err := pool.QueryRow(context.Background(), "SELECT count(*) FROM webhooks WHERE chain_beat_at = $1", at).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	if woke, err := s.WakeChains(context.Background(), now, 2); err != nil || len(woke) != 2 || beats(now) != 2 {
		t.Errorf("WakeChains of 2: %d, %v; %d opened", len(woke), err, beats(now))
	}
	if took, err := s.ReclaimChains(context.Background(), now.Add(time.Second), now, 2); err != nil || len(took) != 2 || beats(now.Add(time.Second)) != 2 {
		t.Errorf("ReclaimChains of 2: %d, %v; %d taken", len(took), err, beats(now.Add(time.Second)))
	}
}

// since is the statements sent from the nth on, and their arguments.
func (s *statements) since(n int) ([]string, [][]any) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return slices.Clone(s.sql[n:]), slices.Clone(s.args[n:])
}

// explain is EXPLAIN options sql, args its parameters, in a transaction that keeps the planner from sequential scans
// and rolls back: a statement EXPLAIN ANALYZE runs writes.
func explain(t *testing.T, pool *pgxpool.Pool, options, sql string, args []any) string {
	t.Helper()
	ctx := context.Background()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var lines []string
	_, err = tx.Exec(ctx, "SET LOCAL enable_seqscan = off")
	if err == nil {
		var rows pgx.Rows
		if rows, err = tx.Query(ctx, "EXPLAIN "+options+" "+sql, args...); err == nil {
			lines, err = pgx.CollectRows(rows, pgx.RowTo[string])
		}
	}
	if err != nil {
		t.Fatal(err)
	}
	plan := strings.Join(lines, "\n")
	t.Logf("EXPLAIN %s %s\n%s", options, strings.SplitN(sql, "\n", 2)[0], plan)
	return plan
}

// Head, and EndIfIdle's second and third steps, probe the head index (M8 P2d spec §2.5, R4, re-107 m3): on a chain of
// 1000 rows due later and no test delivery, each statement they send to webhook_deliveries, EXPLAIN ANALYZE'd as sent,
// scans an index of the table, the head index for the due rows with next_attempt_at in its condition and for wake_at,
// and removes no row by a filter. WakeChains and ReclaimChains scan their partial indexes (R11, R12).
func TestTheChainsStatementsProbeTheirIndexes(t *testing.T) {
	s, pool, sent := newTracedStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	h, token := withChain(t, s, w, 1)
	other, _ := withChain(t, s, w, 2)
	exec(t, pool, `INSERT INTO webhook_deliveries (id, webhook_id, event_id, event_type, occurred_at, resource_kind, resource_id, changes, ping, next_attempt_at)
		SELECT gen_random_uuid(), hook, gen_random_uuid(), 'issue.updated', $3, 'issue', gen_random_uuid(), '[]', false, $3::timestamptz + n * interval '1 second'
		FROM generate_series(1, 1000) AS n, unnest(ARRAY[$1::uuid, $2::uuid]) AS hook`, h, other, now.Add(time.Hour))
	exec(t, pool, "ANALYZE webhook_deliveries")
	statements, _ := sent.since(0)
	from := len(statements)
	_, state, err := s.Head(ctx, h, token, now)
	more, stale, errEnd := endIfIdle(s, pool, h, token)
	if state != app.HeadNone || more || stale || errors.Join(err, errEnd) != nil {
		t.Fatalf("Head %v; EndIfIdle more %v, stale %v; %v", state, more, stale, errors.Join(err, errEnd))
	}
	statements, args := sent.since(from)
	probed := 0
	for i, sql := range statements {
		if !strings.Contains(sql, "webhook_deliveries") {
			continue
		}
		probed++
		plan, name := explain(t, pool, "(ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF)", sql, args[i]), strings.SplitN(sql, "\n", 2)[0]
		for _, m := range regexp.MustCompile(`Rows Removed by Filter: (\d+)`).FindAllStringSubmatch(plan, -1) {
			if m[1] != "0" {
				t.Errorf("%s removes %s rows by a filter", name, m[1])
			}
		}
		if strings.Contains(plan, "Seq Scan on webhook_deliveries") || !strings.Contains(plan, "using webhook_deliveries_webhook_id_ping") ||
			(strings.Contains(sql, "next_attempt_at <=") && !regexp.MustCompile(`Index Cond: .*next_attempt_at <=`).MatchString(plan)) ||
			(strings.Contains(sql, "UPDATE webhooks") && !strings.Contains(plan, "using webhook_deliveries_webhook_id_ping_next_attempt_at_id_idx")) {
			t.Errorf("%s does not probe its index of webhook_deliveries by its condition", name)
		}
	}
	if probed != 5 {
		t.Errorf("%d statements of Head and EndIfIdle read webhook_deliveries; want 5: two probes each and wake_at", probed)
	}
	statements, _ = sent.since(0)
	from = len(statements)
	_, errWake := s.WakeChains(ctx, now, 10)
	_, errReclaim := s.ReclaimChains(ctx, now, now, 10)
	statements, args = sent.since(from)
	if errors.Join(errWake, errReclaim) != nil || len(statements) != 2 {
		t.Fatalf("%v; %d statements", errors.Join(errWake, errReclaim), len(statements))
	}
	for i, index := range []string{"webhooks_wake_at_idx", "webhooks_chain_id_idx"} {
		if plan := explain(t, pool, "(COSTS OFF)", statements[i], args[i]); !strings.Contains(plan, " on "+index) && !strings.Contains(plan, " using "+index) {
			t.Errorf("%s does not scan %s", strings.SplitN(statements[i], "\n", 2)[0], index)
		}
	}
}
