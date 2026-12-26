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

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// projectProbe subscribes to the events of a project's writes on a project route's dispatcher (M8 P2a spec 2.6): it
// takes each in the request's transaction, where it reads the project, which must be as this write left it, last
// changed at the event's moment by its actor; keeps it; and answers fail, which a test sets to make the write fail.
type projectProbe struct {
	t      *testing.T
	pool   *pgxpool.Pool
	events []shared.Event
	fail   error
}

func (p *projectProbe) subscriber() shared.EventSubscriber {
	return shared.EventSubscriber{Name: "project probe", Types: []string{"project.created", "project.updated", "project.archived", "project.unarchived"},
		Handle: func(ctx context.Context, e shared.Event) error {
			if _, ok := postgres.Tx(ctx); !ok {
				p.t.Errorf("%s published outside the request's transaction", e.Type)
			}
			var at time.Time
			var by uuid.UUID
			if err := postgres.DB(ctx, p.pool).QueryRow(ctx, "SELECT updated_at, updated_by_id FROM projects WHERE id = $1", e.Entity.ID).Scan(&at, &by); err != nil {
				return fmt.Errorf("%s: its row in the transaction: %w", e.Type, err)
			}
			if !at.Equal(e.OccurredAt) || e.ActorID == nil || by != *e.ActorID {
				p.t.Errorf("%s at %s by %v; its row, read in the transaction, last changed at %s by %s: want this write's", e.Type, e.OccurredAt, e.ActorID, at, by)
			}
			p.events = append(p.events, e)
			return p.fail
		}}
}

// projectRow is the project id as the pool reads it, outside any request: its name, identifier and last change.
func (w issueWorld) projectRow(t *testing.T, id uuid.UUID) (string, time.Time) {
	t.Helper()
	var name, identifier string
	var at time.Time
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT name, identifier, updated_at FROM projects WHERE id = $1", id).Scan(&name, &identifier, &at); err != nil {
		t.Fatal(err)
	}
	return name + " " + identifier + " " + at.String(), at
}

// The project module's writes publish their events in their transactions, after their writes (M8 P2a spec 2.2, 2.6,
// R3–R5): alice creates Site in Acme, led by bob (project.created); changes nothing — none given, then its name as it
// is — which writes Site, its last change stamped, and publishes nothing (R4); changes fifteen of its sixteen fields,
// all but its uploaded cover (project.updated: the fields it changes, by their keys and in the read shape's order —
// the lead and the default assignee by their ids, the network and archive_in in decimal, the switches true or false,
// logo_props its JSON, the built-in cover it had none of nil); archives it (project.archived), unarchives it
// (project.unarchived), and unarchives it again, which writes it and publishes nothing. Each names Site, Acme and alice
// at the moment its write stamped; only the change carries changes. A subscriber's failure fails the write: 500, Site
// as it was.
func TestProjectWritesPublishTheirEvents(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	probe := &projectProbe{t: t, pool: w.pool}
	route := newProjectRouteWithPublisher(t, w.pool, postgres.NewTxManager(w.pool, 2*time.Second), authorizerOn(w.pool),
		workspace.Provide(w.pool, nil).WorkspaceMembers, projectDeletionPublisher(t, w.pool, probe.subscriber()))
	alice, bob := w.ids["alice"], w.ids["bob"]
	send := func(method, path, body string, want int) string {
		t.Helper()
		return route.answerWithin(t, w.contract, method, path, alice, body, want)
	}
	var site struct {
		ID       uuid.UUID `json:"id"`
		Timezone string    `json:"timezone"`
	}
	decodeAnswer(t, send(http.MethodPost, "/api/v0/workspaces/acme/projects", fmt.Sprintf(`{"name":"Site","identifier":"SITE","project_lead_id":%q}`, bob),
		http.StatusCreated), &site)
	if site.Timezone == "Europe/Paris" {
		t.Fatalf("Site in %s, the time zone it is changed to", site.Timezone)
	}
	path := "/api/v0/projects/" + site.ID.String()
	// writesAlone sends a write that changes nothing of Site: it is written, its last change stamped later, and nothing
	// is published.
	writesAlone := func(method, path, body string) {
		t.Helper()
		published := len(probe.events)
		_, before := w.projectRow(t, site.ID)
		send(method, path, body, http.StatusOK)
		if _, after := w.projectRow(t, site.ID); !after.After(before) || len(probe.events) != published {
			t.Errorf("%s %s %s: Site last changed at %s, then %s, published %+v; want it written and nothing published", method, path, body, before, after,
				probe.events[published:])
		}
	}
	writesAlone(http.MethodPatch, path, `{}`)
	writesAlone(http.MethodPatch, path, `{"name":"Site"}`)
	logo := `{"in_use":"emoji","emoji":{"value":"128640"}}`
	send(http.MethodPatch, path, fmt.Sprintf(`{"name":"Site 2","description":"Ship it","identifier":"SITE2","network":0,"project_lead_id":%q,`+
		`"default_assignee_id":%q,"cycle_view":true,"module_view":true,"issue_views_view":true,"intake_view":true,"guest_view_all_features":true,`+
		`"archive_in":3,"logo_props":%s,"timezone":"Europe/Paris","cover_builtin_id":"cover-03"}`, alice, bob, logo), http.StatusOK)
	send(http.MethodPost, path+"/archive", "", http.StatusOK)
	send(http.MethodPost, path+"/unarchive", "", http.StatusOK)
	writesAlone(http.MethodPost, path+"/unarchive", "")
	no, yes := eventValue("false"), eventValue("true")
	want := []struct {
		kind    string
		changes []shared.Change
	}{
		{"project.created", nil},
		{"project.updated", []shared.Change{{Field: "name", Old: eventValue("Site"), New: eventValue("Site 2")},
			{Field: "description", Old: eventValue(""), New: eventValue("Ship it")}, {Field: "identifier", Old: eventValue("SITE"), New: eventValue("SITE2")},
			{Field: "network", Old: eventValue("2"), New: eventValue("0")}, {Field: "project_lead_id", OldID: &bob, NewID: &alice},
			{Field: "default_assignee_id", NewID: &bob}, {Field: "cycle_view", Old: no, New: yes}, {Field: "module_view", Old: no, New: yes},
			{Field: "issue_views_view", Old: no, New: yes}, {Field: "intake_view", Old: no, New: yes}, {Field: "guest_view_all_features", Old: no, New: yes},
			{Field: "archive_in", Old: eventValue("0"), New: eventValue("3")}, {Field: "logo_props", Old: eventValue("{}"), New: &logo},
			{Field: "timezone", Old: &site.Timezone, New: eventValue("Europe/Paris")}, {Field: "cover_builtin_id", New: eventValue("cover-03")}}},
		{"project.archived", nil},
		{"project.unarchived", nil},
	}
	if len(probe.events) != len(want) {
		t.Fatalf("events %+v, want %d: %v", probe.events, len(want), want)
	}
	seen := map[uuid.UUID]bool{}
	for n, e := range probe.events {
		expected := shared.Event{ID: e.ID, Type: want[n].kind, OccurredAt: e.OccurredAt, WorkspaceID: w.acme, ProjectID: site.ID, ActorID: &alice,
			Entity: shared.EntityRef{Kind: "project", ID: site.ID}, Changes: want[n].changes}
		if e.ID == uuid.Nil() || seen[e.ID] || !reflect.DeepEqual(e, expected) {
			t.Errorf("event %d %+v %s\nwant %+v %s", n, e, planningChanges(e.Changes), expected, planningChanges(expected.Changes))
		}
		seen[e.ID] = true
	}
	before, _ := w.projectRow(t, site.ID)
	probe.fail = errors.New("a subscriber failed")
	send(http.MethodPatch, path, `{"name":"Site 3"}`, http.StatusInternalServerError)
	if after, _ := w.projectRow(t, site.ID); after != before {
		t.Errorf("a refused publication left Site %s, want it as it was: %s", after, before)
	}
}
