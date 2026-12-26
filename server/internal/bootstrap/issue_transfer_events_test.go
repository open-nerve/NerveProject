package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/clock"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// transferProbe takes the issue.updated events of a publication at once on a planning route's dispatcher (M8 P2a spec
// 2.7), as a batch subscriber does: in the request's transaction, where it reads each one's work item, which must be as
// the transfer left it — in the cycle it joined, last changed at the event's moment by its actor; keeps each batch; and
// answers fail, which a test sets to make the transfer fail.
type transferProbe struct {
	t       *testing.T
	pool    *pgxpool.Pool
	batches [][]shared.Event
	fail    error
}

func (p *transferProbe) subscriber() shared.EventSubscriber {
	return shared.EventSubscriber{Name: "transfer probe", Types: []string{"issue.updated"}, HandleAll: func(ctx context.Context, events []shared.Event) error {
		if _, ok := postgres.Tx(ctx); !ok {
			p.t.Errorf("%d issue.updated published outside the request's transaction", len(events))
		}
		for _, e := range events {
			var at time.Time
			var by, cycle uuid.UUID
			row := postgres.DB(ctx, p.pool).QueryRow(ctx, `SELECT i.updated_at, i.updated_by_id,
				(SELECT c.cycle_id FROM cycle_issues c WHERE c.issue_id = i.id AND c.deleted_at IS NULL) FROM issues i WHERE i.id = $1`, e.Entity.ID)
			if err := row.Scan(&at, &by, &cycle); err != nil {
				return fmt.Errorf("work item %s in the transaction: %w", e.Entity.ID, err)
			}
			if len(e.Changes) != 1 || e.Changes[0].NewID == nil || cycle != *e.Changes[0].NewID || !at.Equal(e.OccurredAt) || e.ActorID == nil || by != *e.ActorID {
				p.t.Errorf("%s of %s at %s by %v %s; read in the transaction, in cycle %s, last changed at %s by %s: want this transfer's",
					e.Type, e.Entity.ID, e.OccurredAt, e.ActorID, planningChanges(e.Changes), cycle, at, by)
			}
		}
		p.batches = append(p.batches, events)
		return p.fail
	}}
}

// cyclesOf is the cycle each of items is in, as the pool reads it, outside any request.
func (w issueWorld) cyclesOf(t *testing.T, items []uuid.UUID) []uuid.UUID {
	t.Helper()
	var cycles []uuid.UUID
	for _, item := range items {
		var cycle uuid.UUID
		if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT cycle_id FROM cycle_issues WHERE issue_id = $1 AND deleted_at IS NULL", item).Scan(&cycle); err != nil {
			t.Fatal(err)
		}
		cycles = append(cycles, cycle)
	}
	return cycles
}

// A transfer publishes, in its transaction and after its writes, once, one issue.updated for each work item it moves
// (M8 P2a spec 2.2, 2.7): Sprint, ended two days ago, has a, b and c in Todo; alice transfers them to Next through
// planning's route, whose dispatcher hands a batch probe the three at once — each of its work item, in id order, in
// Acme's Web, by alice at the transfer's moment, a new id each, its one change cycles from Sprint to Next by their names
// and ids. A transfer that finds none to move publishes nothing. Before them, a probe's failure fails the transfer: 500,
// the three still in Sprint.
func TestATransferPublishesItsMovedWorkItemsAtOnce(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	w.turnCyclesOn(t, w.web)
	now := time.Now()
	day := func(days int) string { return shanghaiDay(t, now, days) }
	sprint := w.newCycle(t, "alice", datesBody("Sprint", day(-10), day(2)))
	next := w.newCycle(t, "alice", datesBody("Next", day(5), day(10)))
	var items []uuid.UUID
	for _, name := range []string{"a", "b", "c"} {
		items = append(items, w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":%q,"state_id":%q,"cycle_id":%q}`, name, w.todo, sprint)))
	}
	slices.SortFunc(items, uuid.UUID.Compare)
	w.send(t, "alice", http.MethodPatch, "/api/v0/cycles/"+sprint.String(), `{"start_date":"`+day(-10)+`","end_date":"`+day(-2)+`"}`, http.StatusOK)
	probe := &transferProbe{t: t, pool: w.pool}
	route := newPlanningRouteWithSubscribers(t, w.pool, postgres.NewTxManager(w.pool, 2*time.Second), clock.System{}, probe.subscriber())
	transfers := func(want int) int64 {
		t.Helper()
		var answer struct {
			Transferred int64 `json:"transferred_issues"`
		}
		if body := route.answerWithin(t, w.contract, http.MethodPost, transferPath(sprint), w.ids["alice"], transferBody(next), want); want == http.StatusOK {
			decodeAnswer(t, body, &answer)
		}
		return answer.Transferred
	}

	probe.fail = errors.New("a subscriber failed")
	transfers(http.StatusInternalServerError)
	if cycles := w.cyclesOf(t, items); !slices.Equal(cycles, []uuid.UUID{sprint, sprint, sprint}) {
		t.Errorf("a refused publication left the work items in %v, want each still in Sprint %s", cycles, sprint)
	}

	probe.fail, probe.batches = nil, nil
	if moved := transfers(http.StatusOK); moved != 3 {
		t.Fatalf("the transfer moved %d; want a, b and c", moved)
	}
	if len(probe.batches) != 1 || len(probe.batches[0]) != 3 {
		t.Fatalf("the probe took %d publications %+v; want one of three", len(probe.batches), probe.batches)
	}
	alice, sprintName, nextName := w.ids["alice"], "Sprint", "Next"
	seen := map[uuid.UUID]bool{}
	for n, e := range probe.batches[0] {
		want := shared.Event{ID: e.ID, Type: "issue.updated", OccurredAt: probe.batches[0][0].OccurredAt, WorkspaceID: w.acme, ProjectID: w.web, ActorID: &alice,
			Entity: shared.EntityRef{Kind: "issue", ID: items[n]}, Changes: []shared.Change{{Field: "cycles", Old: &sprintName, New: &nextName, OldID: &sprint, NewID: &next}}}
		if e.ID == uuid.Nil() || seen[e.ID] || !reflect.DeepEqual(e, want) {
			t.Errorf("event %d %+v %s\nwant %+v %s", n, e, planningChanges(e.Changes), want, planningChanges(want.Changes))
		}
		seen[e.ID] = true
	}

	if moved := transfers(http.StatusOK); moved != 0 || len(probe.batches) != 1 {
		t.Errorf("a transfer of none moved %d, the probe took %d publications; want 0 and none more", moved, len(probe.batches))
	}
}
