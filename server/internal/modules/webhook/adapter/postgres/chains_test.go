package postgresadapter_test

import (
	"context"
	"encoding/json"
	"errors"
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
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

// The chains' cells of one connection (M8 P2d spec §2.5): a chain's rows, its head and its end here; opening chains and the
// chains' statements' plans in chain_open_test.go; the cells of two connections in chain_fence_test.go and
// chain_takeover_test.go. Every moment is a parameter, the runtime clock's now here: no statement reads the
// database's clock.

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
		more, stale, err = s.EndIfIdle(ctx, hookID, token, func() time.Time { return now })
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

// Head reads a row back with its attempts and the errors of steps recorded on it, from which the drain counts the
// next one's backoff (M8 P2d spec §2.5, R12; T7's ruling): one attempt and three errors, the row due at now still.
func TestHeadReadsARowsAttemptsAndStepErrors(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	h, token := withChain(t, s, w, 1)
	d := pendingOf(1, h, w.owner, now)
	insertPending(t, s, []app.PendingDelivery{d})
	errs := []error{s.Reschedule(ctx, d.ID, now)}
	for range 3 {
		_, err := s.RecordStepError(ctx, d.ID, now)
		errs = append(errs, err)
	}
	got, state, err := s.Head(ctx, h, token, now)
	if errors.Join(append(errs, err)...) != nil || state != app.HeadFound || got.ID != d.ID || got.Attempts != 1 || got.Errors != 3 {
		t.Errorf("head %+v, %v, %v; want %v with one attempt and three errors", got, state, errors.Join(append(errs, err)...), d.ID)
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
	if _, _, err := s.EndIfIdle(ctx, idle, idleToken, func() time.Time { return now }); err == nil {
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
