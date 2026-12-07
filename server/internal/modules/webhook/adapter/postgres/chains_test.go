package postgresadapter_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"reflect"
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
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// The chains' cells of one connection (M8 P2d spec §2.5); chain_fence_test.go has those of two. Every moment is a
// parameter, the runtime clock's now here: no statement reads the database's clock.

// pendingOf is the delivery n of the webhook hookID, due at due: an update of an issue by actor, with one change.
func pendingOf(n int, hookID, actor uuid.UUID, due time.Time) app.PendingDelivery {
	before, after := "Todo", "Done"
	return app.PendingDelivery{ID: numberedID(100 + n), WebhookID: hookID, Due: due, Event: domain.External{ID: numberedID(200 + n),
		Type: "issue.updated", OccurredAt: now.Add(-time.Minute), ActorID: &actor, Resource: domain.Resource{Kind: domain.KindIssue, ID: numberedID(300 + n)},
		Changes: []domain.Change{{Field: "state", OldValue: &before, NewValue: &after}}}}
}

// pingOf is the test delivery n of the webhook hookID by actor, due at now.
func pingOf(n int, hookID, actor uuid.UUID) app.PendingDelivery {
	return app.PendingDelivery{ID: numberedID(100 + n), WebhookID: hookID, Due: now, Event: domain.External{ID: numberedID(200 + n),
		Type: domain.TypePing, OccurredAt: now, ActorID: &actor}}
}

// withChain stores the webhook n of w's workspace and opens its chain at now: its id and its token.
func withChain(t *testing.T, s *postgresadapter.Store, w world, n int) (hookID, token uuid.UUID) {
	t.Helper()
	h := hook(n, w.workspace, w.owner, now)
	insertHooks(t, s, h)
	chains, err := s.StartChains(context.Background(), []uuid.UUID{h.ID}, now)
	if err != nil || len(chains) != 1 {
		t.Fatalf("open the chain of webhook %d: %v, %v", n, chains, err)
	}
	return h.ID, chains[0].ChainID
}

// insertPending stores ds through the store, and pings each of pings.
func insertPending(t *testing.T, s *postgresadapter.Store, ds []app.PendingDelivery, pings ...app.PendingDelivery) {
	t.Helper()
	if err := s.InsertDeliveries(context.Background(), ds); err != nil {
		t.Fatal(err)
	}
	for _, p := range pings {
		if _, err := s.EnqueuePing(context.Background(), p); err != nil {
			t.Fatal(err)
		}
	}
}

// chainOf is the webhook id's chain: its token, its beat and wake_at from now, - for none, and the row's version
// (xmin), which a statement that writes nothing keeps.
func chainOf(t *testing.T, pool *pgxpool.Pool, id uuid.UUID) string {
	t.Helper()
	var s string
	if err := pool.QueryRow(context.Background(), `SELECT concat_ws(' ', 'chain=' || coalesce(chain_id::text, '-'),
			'beat=' || coalesce((chain_beat_at - $2::timestamptz)::text, '-'), 'wake=' || coalesce((wake_at - $2::timestamptz)::text, '-'), 'xmin=' || xmin)
		FROM webhooks WHERE id = $1`, id, now).Scan(&s); err != nil {
		t.Fatal(err)
	}
	return s
}

// pendingIDs are the ids of the webhook hookID's pending rows, in id order.
func pendingIDs(t *testing.T, pool *pgxpool.Pool, hookID uuid.UUID) (ids []uuid.UUID) {
	t.Helper()
	if err := pool.QueryRow(context.Background(), "SELECT coalesce(array_agg(id ORDER BY id), '{}') FROM webhook_deliveries WHERE webhook_id = $1",
		hookID).Scan(&ids); err != nil {
		t.Fatal(err)
	}
	return ids
}

// endIfIdle is EndIfIdle in a transaction of its own, the app's kind.
func endIfIdle(s *postgresadapter.Store, pool *pgxpool.Pool, hookID, token uuid.UUID) (more, stale bool, err error) {
	err = postgres.NewTxManager(pool, 5*time.Second).WithinTx(context.Background(), func(ctx context.Context) (err error) {
		more, stale, err = s.EndIfIdle(ctx, hookID, token, now)
		return err
	})
	return more, stale, err
}

// InsertDeliveries stores each delivery's facts, never tried, no step error, due as given, a system write's actor none
// and no changes an empty list; Head reads them back, the earlier due first (M8 P2d spec §2.4, §2.5).
func TestInsertDeliveriesStoresTheFactsAndHeadReadsThemBack(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	h, token := withChain(t, s, w, 1)
	byOwner, system := pendingOf(1, h, w.owner, now.Add(-2*time.Second)), pendingOf(2, h, w.owner, now.Add(-time.Second))
	system.Event.Type, system.Event.ActorID, system.Event.Changes = "issue.created", nil, nil
	insertPending(t, s, []app.PendingDelivery{byOwner, system})
	var stored string
	if err := pool.QueryRow(ctx, `SELECT string_agg(concat_ws(' ', ping, attempts, errors, next_attempt_at - $2::timestamptz, actor_id IS NULL, changes),
			' | ' ORDER BY id) FROM webhook_deliveries WHERE webhook_id = $1`, h, now).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if want := `f 0 0 -00:00:02 f [{"field": "state", "new_value": "Done", "old_value": "Todo"}] | f 0 0 -00:00:01 t []`; stored != want {
		t.Errorf("stored %q, want %q", stored, want)
	}
	for _, d := range []app.PendingDelivery{byOwner, system} {
		got, state, err := s.Head(ctx, h, token, now)
		if err != nil || state != app.HeadFound {
			t.Fatalf("head: %v, %v", state, err)
		}
		changes := []domain.Change{}
		if err := json.Unmarshal(got.Changes, &changes); err != nil {
			t.Fatal(err)
		}
		if got.ID != d.ID || got.Ping || got.EventID != d.Event.ID || got.EventType != d.Event.Type || !got.OccurredAt.Equal(d.Event.OccurredAt) ||
			!reflect.DeepEqual(got.ActorID, d.Event.ActorID) || got.Resource != d.Event.Resource || got.Attempts != 0 ||
			!reflect.DeepEqual(changes, append([]domain.Change{}, d.Event.Changes...)) {
			t.Errorf("head %+v (changes %s)\nwant %+v", got, got.Changes, d)
		}
		if err := s.Finish(ctx, got.ID); err != nil {
			t.Fatal(err)
		}
	}
}

// The head is the pending test delivery, then the due rows by their moment, then by id; a row due later is not the
// head until it is due (M8 P2d spec §2.5, R4, R10).
func TestHeadIsThePingThenTheDueRowsByMomentAndID(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	h, token := withChain(t, s, w, 1)
	insertPending(t, s, []app.PendingDelivery{pendingOf(1, h, w.owner, now.Add(time.Hour)), pendingOf(3, h, w.owner, now.Add(-time.Second)),
		pendingOf(2, h, w.owner, now.Add(-time.Second)), pendingOf(4, h, w.owner, now.Add(-3*time.Second))}, pingOf(5, h, w.owner))
	for _, c := range []struct {
		at   time.Time
		want int
	}{{now, 105}, {now, 104}, {now, 102}, {now, 103}, {now, 0}, {now.Add(time.Hour), 101}} {
		got, state, err := s.Head(ctx, h, token, c.at)
		if (c.want == 0) != (state == app.HeadNone) || (c.want != 0 && (state != app.HeadFound || got.ID != numberedID(c.want))) || err != nil {
			t.Fatalf("head at %v: %v, %v, %v; want %d", c.at.Sub(now), got.ID, state, err, c.want)
		}
		if err := s.Finish(ctx, got.ID); err != nil {
			t.Fatal(err)
		}
	}
}

// Only the chain's token holds it (M8 P2d spec §2.5, R12): Beat, HoldsChain, Head and EndIfIdle given another answer
// it does not and write nothing, a chain with a due row, one without and a webhook whose row is gone alike; given the
// token, Beat records the beat. EndIfIdle runs only in a transaction (R2).
func TestOnlyTheTokenHoldsTheChain(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	busy, busyToken := withChain(t, s, w, 1)
	idle, idleToken := withChain(t, s, w, 2)
	insertPending(t, s, []app.PendingDelivery{pendingOf(1, busy, w.owner, now)})
	other, gone := uuid.NewV7(), uuid.NewV7()
	before := map[uuid.UUID]string{busy: chainOf(t, pool, busy), idle: chainOf(t, pool, idle)}
	for _, h := range []uuid.UUID{busy, idle, gone} {
		beat, errBeat := s.Beat(ctx, h, other, now.Add(time.Second))
		held, errHeld := s.HoldsChain(ctx, h, other)
		_, state, errHead := s.Head(ctx, h, other, now)
		more, stale, errEnd := endIfIdle(s, pool, h, other)
		if beat || held || state != app.HeadStale || more || !stale || errors.Join(errBeat, errHeld, errHead, errEnd) != nil {
			t.Errorf("%v with another token: Beat %v, HoldsChain %v, Head %v, EndIfIdle more %v stale %v, %v", h, beat, held, state, more, stale,
				errors.Join(errBeat, errHeld, errHead, errEnd))
		}
	}
	if _, _, err := s.EndIfIdle(ctx, idle, idleToken, now); err == nil {
		t.Error("EndIfIdle outside a transaction succeeded")
	}
	for h, was := range before {
		if got := chainOf(t, pool, h); got != was {
			t.Errorf("%v: %s, was %s", h, got, was)
		}
	}
	held, err := s.HoldsChain(ctx, busy, busyToken)
	if beat, errBeat := s.Beat(ctx, busy, busyToken, now.Add(time.Second)); !held || !beat || errors.Join(err, errBeat) != nil ||
		!strings.Contains(chainOf(t, pool, busy), " beat=00:00:01 ") {
		t.Errorf("with the token: HoldsChain %v, Beat %v, %v; %s", held, beat, errors.Join(err, errBeat), chainOf(t, pool, busy))
	}
}

// EndIfIdle keeps a chain with a test delivery or a due row, writing nothing, and ends one with neither, its wake_at
// the earliest of its rows' moments, none without a row (M8 P2d spec §2.5, R4).
func TestEndIfIdleEndsAtTheEarliestRowOrKeepsTheChain(t *testing.T) {
	s, pool := newStore(t)
	w := newWorld(t, pool)
	waiting, waitingToken := withChain(t, s, w, 1)
	empty, emptyToken := withChain(t, s, w, 2)
	due, dueToken := withChain(t, s, w, 3)
	pinged, pingedToken := withChain(t, s, w, 4)
	insertPending(t, s, []app.PendingDelivery{pendingOf(1, waiting, w.owner, now.Add(2*time.Hour)), pendingOf(2, waiting, w.owner, now.Add(time.Hour)),
		pendingOf(3, due, w.owner, now)}, pingOf(4, pinged, w.owner))
	for _, c := range []struct {
		hook, token uuid.UUID
		more        bool
		after       string
	}{
		{waiting, waitingToken, false, "chain=- beat=- wake=01:00:00 "},
		{empty, emptyToken, false, "chain=- beat=- wake=- "},
		{due, dueToken, true, chainOf(t, pool, due)},
		{pinged, pingedToken, true, chainOf(t, pool, pinged)},
	} {
		more, stale, err := endIfIdle(s, pool, c.hook, c.token)
		if got := chainOf(t, pool, c.hook); more != c.more || stale || err != nil || !strings.HasPrefix(got, c.after) {
			t.Errorf("EndIfIdle: more %v, stale %v, %v, %s; want more %v and %s", more, stale, err, got, c.more, c.after)
		}
	}
}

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

// A row's attempts, its step errors and its end (M8 P2d spec §2.5, R8, R12): Reschedule counts an attempt and makes the
// row due anew; RecordStepError counts a step's error, no attempt, and answers how many, 0 for a row gone; Finish
// deletes the row; EndDeliveries deletes at most its batch of the webhook's rows, its test delivery only when told, no
// other webhook's; DropDeliveries at most its batch of all. A batch out of 1 to 2147483647 is an error.
func TestARowsAttemptsErrorsAndEnd(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	h, _ := withChain(t, s, w, 1)
	other, _ := withChain(t, s, w, 2)
	insertPending(t, s, []app.PendingDelivery{pendingOf(1, h, w.owner, now), pendingOf(2, h, w.owner, now), pendingOf(3, h, w.owner, now),
		pendingOf(4, other, w.owner, now)}, pingOf(5, h, w.owner))
	errs := []error{s.Reschedule(ctx, numberedID(101), now.Add(time.Minute)), s.Reschedule(ctx, numberedID(101), now.Add(5*time.Minute))}
	var counts []int
	for _, at := range []time.Time{now.Add(time.Second), now.Add(2 * time.Second), now} {
		id := numberedID(101)
		if at.Equal(now) {
			id = uuid.NewV7() // gone
		}
		n, err := s.RecordStepError(ctx, id, at)
		counts, errs = append(counts, n), append(errs, err)
	}
	var row string
	if err := pool.QueryRow(ctx, "SELECT concat_ws(' ', attempts, errors, next_attempt_at - $2::timestamptz) FROM webhook_deliveries WHERE id = $1",
		numberedID(101), now).Scan(&row); err != nil || row != "2 2 00:00:02" || !slices.Equal(counts, []int{1, 2, 0}) || errors.Join(errs...) != nil {
		t.Errorf("two attempts and two step errors: %q, %v, %v, %v; want 2 2 00:00:02 and the counts 1, 2 and 0 for a row gone", row, counts, err,
			errors.Join(errs...))
	}
	if err := s.Finish(ctx, numberedID(101)); err != nil || slices.Contains(pendingIDs(t, pool, h), numberedID(101)) {
		t.Errorf("Finish: %v, %v", err, pendingIDs(t, pool, h))
	}
	for _, c := range []struct {
		withPing    bool
		batch, want int
		left        []uuid.UUID
	}{{false, 1, 1, nil}, {false, 1000, 1, []uuid.UUID{numberedID(105)}}, {true, 1000, 1, []uuid.UUID{}}} {
		n, err := s.EndDeliveries(ctx, h, c.withPing, c.batch)
		if left := pendingIDs(t, pool, h); n != c.want || err != nil || (c.left != nil && !slices.Equal(left, c.left)) || len(pendingIDs(t, pool, other)) != 1 {
			t.Errorf("EndDeliveries with the ping %v, a batch of %d: %d, %v; left %v and the other's %v", c.withPing, c.batch, n, err, left,
				pendingIDs(t, pool, other))
		}
	}
	insertPending(t, s, []app.PendingDelivery{pendingOf(6, h, w.owner, now), pendingOf(7, h, w.owner, now)})
	first, errFirst := s.DropDeliveries(ctx, 2)
	second, errSecond := s.DropDeliveries(ctx, 2)
	if first != 2 || second != 1 || errors.Join(errFirst, errSecond) != nil {
		t.Errorf("DropDeliveries of 2 twice over 3: %d, %d, %v", first, second, errors.Join(errFirst, errSecond))
	}
	for _, batch := range []int{0, -1, math.MaxInt32 + 1} {
		_, errEnd := s.EndDeliveries(ctx, h, true, batch)
		_, errDrop := s.DropDeliveries(ctx, batch)
		_, errWake := s.WakeChains(ctx, now, batch)
		_, errReclaim := s.ReclaimChains(ctx, now, now, batch)
		if errEnd == nil || errDrop == nil || errWake == nil || errReclaim == nil {
			t.Errorf("a batch of %d: %v, %v, %v, %v; want four errors", batch, errEnd, errDrop, errWake, errReclaim)
		}
	}
}

// A webhook has at most one pending test delivery (M8 P2d spec §2.5, R10): a second while one is pending answers the
// first's id and inserts nothing; once it ended, another is inserted. A test delivery heads the chain, of no resource,
// with no changes.
func TestEnqueuePingCoalescesIntoThePendingOne(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	h, token := withChain(t, s, w, 1)
	first, second, third := pingOf(1, h, w.owner), pingOf(2, h, w.deleter), pingOf(3, h, w.deleter)
	id1, err1 := s.EnqueuePing(ctx, first)
	id2, err2 := s.EnqueuePing(ctx, second)
	got, state, err := s.Head(ctx, h, token, now)
	if id1 != first.ID || id2 != first.ID || errors.Join(err1, err2, err) != nil || state != app.HeadFound || got.ID != first.ID || !got.Ping ||
		got.EventType != domain.TypePing || *got.ActorID != w.owner || got.Resource != (domain.Resource{}) || string(got.Changes) != "[]" ||
		!slices.Equal(pendingIDs(t, pool, h), []uuid.UUID{first.ID}) {
		t.Errorf("answered %v and %v, %v; head %+v, %v; pending %v; want the first's id twice", id1, id2, errors.Join(err1, err2, err), got, state,
			pendingIDs(t, pool, h))
	}
	if err := s.Finish(ctx, first.ID); err != nil {
		t.Fatal(err)
	}
	if id, err := s.EnqueuePing(ctx, third); id != third.ID || err != nil {
		t.Errorf("once it ended: %v, %v; want %v", id, err, third.ID)
	}
}

// DisableForBacklog turns off only a webhook on and undeleted, for backlog, and leaves the admin's last write (M8 P2d
// spec §2.5, R9, re-108 m10 ②): one off, for failures or by its admin, and one deleted are not written.
func TestDisableForBacklogTurnsOffOnlyAnUndeletedWebhookThatIsOn(t *testing.T) {
	s, pool := newStore(t)
	hooks := failingHooks(t, s, pool, newWorld(t, pool), "", "is_active = false, disabled_reason = 'failures'", "is_active = false", "deleted_at = updated_at")
	for i, h := range hooks {
		before := row(t, pool, h.ID)
		if i == 0 {
			before = strings.Replace(before, "true - ", "false backlog ", 1)
		}
		if err := s.DisableForBacklog(context.Background(), h.ID); err != nil {
			t.Fatal(err)
		}
		if got := row(t, pool, h.ID); (i == 0 && got[:strings.LastIndex(got, " ")] != before[:strings.LastIndex(before, " ")]) || (i > 0 && got != before) {
			t.Errorf("webhook %d: %q; want %q (its version aside for the first)", i, got, before)
		}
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
