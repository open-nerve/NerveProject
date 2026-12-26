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

	"github.com/open-nerve/NerveProject/server/internal/platform/clock"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// planningProbe subscribes to the events of a cycle's and a module's writes on a planning route's dispatcher (M8 P2a
// spec 2.5): it takes each in the request's transaction, where it reads the row the event tells of, which must be as
// this write left it, last changed at the event's moment by its actor; keeps it; and answers fail, which a test sets to
// make the write fail.
type planningProbe struct {
	t      *testing.T
	pool   *pgxpool.Pool
	events []shared.Event
	fail   error
}

func (p *planningProbe) subscriber() shared.EventSubscriber {
	tables := map[string]string{"cycle": "cycles", "module": "modules"}
	return shared.EventSubscriber{Name: "planning probe", Types: []string{"planning.cycle_created", "planning.cycle_updated", "planning.cycle_archived",
		"planning.cycle_unarchived", "planning.module_created", "planning.module_updated", "planning.module_archived", "planning.module_unarchived"},
		Handle: func(ctx context.Context, e shared.Event) error {
			if _, ok := postgres.Tx(ctx); !ok {
				p.t.Errorf("%s published outside the request's transaction", e.Type)
			}
			var at time.Time
			var by uuid.UUID
			row := postgres.DB(ctx, p.pool).QueryRow(ctx, "SELECT updated_at, updated_by_id FROM "+tables[e.Entity.Kind]+" WHERE id = $1", e.Entity.ID)
			if err := row.Scan(&at, &by); err != nil {
				return fmt.Errorf("%s: its row in the transaction: %w", e.Type, err)
			}
			if !at.Equal(e.OccurredAt) || e.ActorID == nil || by != *e.ActorID {
				p.t.Errorf("%s at %s by %v; its row, read in the transaction, last changed at %s by %s: want this write's", e.Type, e.OccurredAt, e.ActorID, at, by)
			}
			p.events = append(p.events, e)
			return p.fail
		}}
}

// planningEvent is an event the probe should have taken: its type and changes.
type planningEvent struct {
	kind    string
	changes []shared.Change
}

// wantPlanningEvents checks that the probe took want, in order, each of entity, in Acme's Web, by alice, a new id each.
func (w issueWorld) wantPlanningEvents(t *testing.T, p *planningProbe, entity shared.EntityRef, want []planningEvent) {
	t.Helper()
	if len(p.events) != len(want) {
		t.Fatalf("events %+v, want %d: %v", p.events, len(want), want)
	}
	alice, seen := w.ids["alice"], map[uuid.UUID]bool{}
	for n, e := range p.events {
		expected := shared.Event{ID: e.ID, Type: want[n].kind, OccurredAt: e.OccurredAt, WorkspaceID: w.acme, ProjectID: w.web, ActorID: &alice,
			Entity: entity, Changes: want[n].changes}
		if e.ID == uuid.Nil() || seen[e.ID] || !reflect.DeepEqual(e, expected) {
			t.Errorf("event %d %+v %s\nwant %+v %s", n, e, planningChanges(e.Changes), expected, planningChanges(expected.Changes))
		}
		seen[e.ID] = true
	}
}

// planningChanges is changes as "field old→new", a value or an id its text, none <nil>, to read a failure by.
func planningChanges(changes []shared.Change) string {
	text := ""
	for _, c := range changes {
		text += fmt.Sprintf("[%s %s→%s id %s→%s]", c.Field, textOf(c.Old), textOf(c.New), textOf(c.OldID), textOf(c.NewID))
	}
	return text
}

func textOf[T any](v *T) string {
	if v == nil {
		return "<nil>"
	}
	return fmt.Sprint(*v)
}

// planningRow is the row id of table as the pool reads it, outside any request: its name, sort order and last change.
func (w issueWorld) planningRow(t *testing.T, table string, id uuid.UUID) string {
	t.Helper()
	var name string
	var sortOrder float64
	var at time.Time
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT name, sort_order, updated_at FROM "+table+" WHERE id = $1", id).Scan(&name, &sortOrder, &at); err != nil {
		t.Fatal(err)
	}
	return fmt.Sprintf("%s %v %s", name, sortOrder, at)
}

// probedPlanning is a planning route on w's pool, on the system's clock, whose dispatcher hands its events to a probe.
func (w issueWorld) probedPlanning(t *testing.T) (*planningProbe, func(method, path, body string, want int) string) {
	t.Helper()
	probe := &planningProbe{t: t, pool: w.pool}
	route := newPlanningRouteWithSubscribers(t, w.pool, postgres.NewTxManager(w.pool, 2*time.Second), clock.System{}, probe.subscriber())
	return probe, func(method, path, body string, want int) string {
		t.Helper()
		return route.answerWithin(t, w.contract, method, path, w.ids["alice"], body, want)
	}
}

// The app's writes of a cycle publish their events in their transactions, after their writes (M8 P2a spec 2.2, 2.5,
// R3–R5): alice creates the draft Sprint (planning.cycle_created); changes nothing — none given, then its name as it
// is — which publishes nothing; changes its name, description and dates (planning.cycle_updated: the fields it changes,
// by their keys and in the read shape's order, the dates it had none of nil; the description it had none of empty);
// its sort order alone, now that it is completed; archives it, unarchives it (planning.cycle_unarchived), and
// unarchives it again, which writes and publishes nothing. Each names Sprint, Acme, Web and alice at the moment its
// write stamped; only a change carries changes. A subscriber's failure fails the write: 500, Sprint as it was.
func TestCycleWritesPublishTheirEvents(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	w.turnCyclesOn(t, w.web)
	probe, send := w.probedPlanning(t)
	var sprint cycleAnswer
	decodeAnswer(t, send(http.MethodPost, "/api/v0/projects/"+w.web.String()+"/cycles", `{"name":"Sprint"}`, http.StatusCreated), &sprint)
	path := "/api/v0/cycles/" + sprint.ID.String()
	start, end := shanghaiDay(t, time.Now(), -30), shanghaiDay(t, time.Now(), -20)
	for _, body := range []string{`{}`, `{"name":"Sprint"}`, fmt.Sprintf(`{"name":"Sprint 2","description":"Ship it","start_date":%q,"end_date":%q}`, start, end),
		`{"sort_order":12.5}`} {
		send(http.MethodPatch, path, body, http.StatusOK)
	}
	for _, action := range []string{"archive", "unarchive", "unarchive"} {
		send(http.MethodPost, path+"/"+action, "", http.StatusOK)
	}
	w.wantPlanningEvents(t, probe, shared.EntityRef{Kind: "cycle", ID: sprint.ID}, []planningEvent{
		{"planning.cycle_created", nil},
		{"planning.cycle_updated", []shared.Change{{Field: "name", Old: eventValue("Sprint"), New: eventValue("Sprint 2")},
			{Field: "description", Old: eventValue(""), New: eventValue("Ship it")}, {Field: "start_date", New: &start}, {Field: "end_date", New: &end}}},
		{"planning.cycle_updated", []shared.Change{{Field: "sort_order", Old: eventValue("65535"), New: eventValue("12.5")}}},
		{"planning.cycle_archived", nil},
		{"planning.cycle_unarchived", nil},
	})
	before := w.planningRow(t, "cycles", sprint.ID)
	probe.fail = errors.New("a subscriber failed")
	send(http.MethodPatch, path, `{"sort_order":1}`, http.StatusInternalServerError)
	if after := w.planningRow(t, "cycles", sprint.ID); after != before {
		t.Errorf("a refused publication left Sprint %s, want it as it was: %s", after, before)
	}
}

// The app's writes of a module publish their events in their transactions, after their writes, its lead and members
// in its change (M8 P2a spec 2.2, 2.5, R3–R5): alice creates Auth, led by bob, its member (planning.module_created);
// changes nothing — none given, then its name and members as they are; changes its name, description, dates, status,
// lead and members (planning.module_updated: the fields it changes, by their keys and in the read shape's order — the
// lead by its ids, alice added then bob removed, each by its id); its sort order alone; archives it, now completed,
// unarchives it (planning.module_unarchived), and again, which writes and publishes nothing. A subscriber's failure
// fails the write: 500, Auth as it was.
func TestModuleWritesPublishTheirEvents(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	w.turnModulesOn(t, w.web)
	probe, send := w.probedPlanning(t)
	alice, bob := w.ids["alice"], w.ids["bob"]
	var auth moduleAnswer
	decodeAnswer(t, send(http.MethodPost, "/api/v0/projects/"+w.web.String()+"/modules", fmt.Sprintf(`{"name":"Auth","lead_id":%q,"member_ids":[%q]}`, bob, bob),
		http.StatusCreated), &auth)
	path := "/api/v0/modules/" + auth.ID.String()
	start, target := shanghaiDay(t, time.Now(), 0), shanghaiDay(t, time.Now(), 3)
	for _, body := range []string{`{}`, fmt.Sprintf(`{"name":"Auth","member_ids":[%q]}`, bob),
		fmt.Sprintf(`{"name":"Auth 2","description":"Sign in","start_date":%q,"target_date":%q,"status":"completed","lead_id":%q,"member_ids":[%q]}`,
			start, target, alice, alice), `{"sort_order":12.5}`} {
		send(http.MethodPatch, path, body, http.StatusOK)
	}
	for _, action := range []string{"archive", "unarchive", "unarchive"} {
		send(http.MethodPost, path+"/"+action, "", http.StatusOK)
	}
	w.wantPlanningEvents(t, probe, shared.EntityRef{Kind: "module", ID: auth.ID}, []planningEvent{
		{"planning.module_created", nil},
		{"planning.module_updated", []shared.Change{{Field: "name", Old: eventValue("Auth"), New: eventValue("Auth 2")},
			{Field: "description", Old: eventValue(""), New: eventValue("Sign in")}, {Field: "start_date", New: &start}, {Field: "target_date", New: &target},
			{Field: "status", Old: eventValue("planned"), New: eventValue("completed")}, {Field: "lead_id", OldID: &bob, NewID: &alice},
			{Field: "member_ids", NewID: &alice}, {Field: "member_ids", OldID: &bob}}},
		{"planning.module_updated", []shared.Change{{Field: "sort_order", Old: eventValue("65535"), New: eventValue("12.5")}}},
		{"planning.module_archived", nil},
		{"planning.module_unarchived", nil},
	})
	before := w.planningRow(t, "modules", auth.ID)
	probe.fail = errors.New("a subscriber failed")
	send(http.MethodPatch, path, `{"sort_order":1}`, http.StatusInternalServerError)
	if after := w.planningRow(t, "modules", auth.ID); after != before {
		t.Errorf("a refused publication left Auth %s, want it as it was: %s", after, before)
	}
}
