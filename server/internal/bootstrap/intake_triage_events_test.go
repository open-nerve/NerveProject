package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"reflect"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// triageProbe takes the issue.updated events on an issue route's dispatcher (M8 P2a spec 2.8), one at a time: in the
// request's transaction, where it reads the work item's intake row and its last activity of intake, which must be as
// the triage left them — the activity the event's first change, the row in its new status, both at the event's moment,
// by its actor; keeps each event; and answers fail, which a test sets to make the triage fail.
type triageProbe struct {
	t      *testing.T
	pool   *pgxpool.Pool
	events []shared.Event
	fail   error
}

func (p *triageProbe) subscriber() shared.EventSubscriber {
	return shared.EventSubscriber{Name: "triage probe", Types: []string{"issue.updated"}, Handle: func(ctx context.Context, e shared.Event) error {
		if _, ok := postgres.Tx(ctx); !ok {
			p.t.Errorf("issue.updated of %s published outside the request's transaction", e.Entity.ID)
		}
		var status, from, to string
		var changed, at time.Time
		var by uuid.UUID
		row := postgres.DB(ctx, p.pool).QueryRow(ctx, `SELECT ii.status, ii.updated_at, a.old_value, a.new_value, a.created_at, a.actor_id
			FROM intake_issues ii JOIN LATERAL (SELECT old_value, new_value, created_at, actor_id FROM issue_activities
				WHERE issue_id = ii.issue_id AND field = 'intake' ORDER BY created_at DESC, id DESC LIMIT 1) a ON true
			WHERE ii.issue_id = $1 AND ii.deleted_at IS NULL`, e.Entity.ID)
		if err := row.Scan(&status, &changed, &from, &to, &at, &by); err != nil {
			return fmt.Errorf("the intake row and activity of %s in the transaction: %w", e.Entity.ID, err)
		}
		first := shared.Change{Field: "intake", Old: &from, New: &to}
		if len(e.Changes) == 0 || !reflect.DeepEqual(e.Changes[0], first) || status != to || !changed.Equal(e.OccurredAt) || !at.Equal(e.OccurredAt) ||
			e.ActorID == nil || by != *e.ActorID {
			p.t.Errorf("%s of %s at %s by %v %s; read in the transaction: its row %s at %s, its last activity of intake %s → %s at %s by %s; "+
				"want this triage's first", e.Type, e.Entity.ID, e.OccurredAt, e.ActorID, planningChanges(e.Changes), status, changed, from, to, at, by)
		}
		p.events = append(p.events, e)
		return p.fail
	}}
}

// Each triage publishes one issue.updated, in its transaction, after its activity (M8 P2a spec 2.2, 2.8): in Web, its
// intake on, bob submits Declined, Snoozed, Duplicate, Accepted and Kept; through the issue module's route, whose
// dispatcher hands a probe each event, alice declines Declined, snoozes Snoozed, snoozes it again and ends its snooze,
// marks Duplicate a duplicate of Target and accepts Accepted. Each is one event of its work item, in Acme's Web, by alice
// at the moment its intake row is changed at, a new id each, its first change intake from the row's effective status to
// the new one by their names, no ids, none of a snooze's time or a duplicate's target; the accept's then the state's,
// Triage to Backlog, Web's default, by their names and ids. Before them, a probe's failure fails alice's decline of Kept:
// 500, Kept still pending, no activity of intake.
func TestEachTriagePublishesItsIntakeChange(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	w.intakeOn(t)
	items := map[string]uuid.UUID{}
	for _, name := range []string{"Declined", "Snoozed", "Duplicate", "Accepted", "Kept"} {
		items[name] = w.submit(t, "bob", fmt.Sprintf(`{"name":%q}`, name)).ID
	}
	target := w.newWorkItemIn(t, w.web, `{"name":"Target"}`)
	probe := &triageProbe{t: t, pool: w.pool}
	events, err := newDispatcher(issue.EventTypes(), []shared.EventSubscriber{probe.subscriber()})
	if err != nil {
		t.Fatal(err)
	}
	route := newIssueRouteWithPublisher(t, w.pool, postgres.NewTxManager(w.pool, 2*time.Second), clock.System{}, events)
	alice, declined := w.ids["alice"], `{"status":"declined"}`

	probe.fail = errors.New("a subscriber failed")
	route.answerWithin(t, w.contract, http.MethodPost, triagePath(items["Kept"]), alice, declined, http.StatusInternalServerError)
	if got := w.triageTrail(t, items["Kept"]); got != "pending in Triage" {
		t.Errorf("a refused publication left Kept %q; want it pending in Triage, no activity of intake", got)
	}

	probe.fail = nil
	triageState, backlog, triageName, backlogName := stateID(t, w.pool, w.web, "Triage"), stateID(t, w.pool, w.web, "Backlog"), "Triage", "Backlog"
	till, later := time.Now().Add(time.Hour).UTC().Truncate(time.Microsecond), time.Now().Add(2*time.Hour).UTC().Truncate(time.Microsecond)
	intake := func(from, to string) shared.Change { return shared.Change{Field: "intake", Old: &from, New: &to} }
	for _, c := range []struct {
		name, item, body string
		changes          []shared.Change
	}{
		{"a decline", "Declined", declined, []shared.Change{intake("pending", "declined")}},
		{"a snooze", "Snoozed", snoozedTill(till), []shared.Change{intake("pending", "snoozed")}},
		{"a snooze again", "Snoozed", snoozedTill(later), []shared.Change{intake("snoozed", "snoozed")}},
		{"the end of a snooze", "Snoozed", `{"status":"pending"}`, []shared.Change{intake("snoozed", "pending")}},
		{"a duplicate", "Duplicate", duplicateOf(target), []shared.Change{intake("pending", "duplicate")}},
		{"an accept", "Accepted", `{"status":"accepted"}`, []shared.Change{intake("pending", "accepted"),
			{Field: "state", Old: &triageName, New: &backlogName, OldID: &triageState, NewID: &backlog}}},
	} {
		probe.events = nil
		item := items[c.item]
		route.answerWithin(t, w.contract, http.MethodPost, triagePath(item), alice, c.body, http.StatusOK)
		var at time.Time
		if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT updated_at FROM intake_issues WHERE issue_id = $1 AND deleted_at IS NULL", item).Scan(&at); err != nil {
			t.Fatal(err)
		}
		if len(probe.events) != 1 {
			t.Errorf("%s published %d issue.updated %+v; want one", c.name, len(probe.events), probe.events)
			continue
		}
		e := probe.events[0]
		want := shared.Event{ID: e.ID, Type: "issue.updated", OccurredAt: e.OccurredAt, WorkspaceID: w.acme, ProjectID: w.web, ActorID: &alice,
			Entity: shared.EntityRef{Kind: "issue", ID: item}, Changes: c.changes}
		if e.ID == uuid.Nil() || e.ID == item || !e.OccurredAt.Equal(at) || !reflect.DeepEqual(e, want) {
			t.Errorf("%s published %+v %s, its intake row changed at %s\nwant %+v %s", c.name, e, planningChanges(e.Changes), at, want,
				planningChanges(want.Changes))
		}
	}
}
