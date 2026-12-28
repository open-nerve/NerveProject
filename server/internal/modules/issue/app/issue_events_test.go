package app_test

import (
	"context"
	"errors"
	"math"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// recordedEvents records the events published to it, each checked in the
// business transaction and handed to before first, and answers fail;
// batches counts its PublishAll, which records each of its events as
// Publish does, in their order, and stops at the first failure (M8 P2a spec
// 2.9, R14).
type recordedEvents struct {
	t       *testing.T
	rows    []shared.Event
	batches int
	fail    error
	before  func(shared.Event)
}

func (p *recordedEvents) Publish(ctx context.Context, e shared.Event) error {
	p.t.Helper()
	if !sharedtest.InTx(ctx) {
		p.t.Fatal("event lost business transaction context")
	}
	if p.before != nil {
		p.before(e)
	}
	p.rows = append(p.rows, e)
	return p.fail
}
func (p *recordedEvents) PublishAll(ctx context.Context, events []shared.Event) error {
	p.t.Helper()
	p.batches++
	for _, e := range events {
		if err := p.Publish(ctx, e); err != nil {
			return err
		}
	}
	return nil
}
func eventCreate(w *world, p shared.EventPublisher) *app.CreateIssue {
	return app.NewCreateIssue(app.CreateIssueDeps{Locks: w.locks, Creation: app.NewIssueCreation(app.IssueCreationDeps{Attachments: noIssueAttachments{}, Events: p, Issues: w.issues, Sequences: w.project, States: w.project, Labels: w.project, Members: w.project, Profiles: w.profiles, Clock: w.log.clock(), Sanitizer: descriptionSanitizer{}})})
}
func eventUpdate(w *world, p shared.EventPublisher) *app.UpdateIssue {
	return app.NewUpdateIssue(app.UpdateIssueDeps{Locks: w.locks, Clock: w.log.clock(), Update: app.NewIssueUpdate(app.IssueUpdateDeps{Events: p, Answers: w.answers, Issues: w.issues, States: w.project, Labels: w.project, Members: w.project, Profiles: w.profiles, Sanitizer: descriptionSanitizer{}})})
}
func evptr[T any](v T) *T { return &v }

// wantEnvelope checks all of e but its changes: of kind, about entity, in
// project of acme, by alice at the write's moment, with an id of its own.
func wantEnvelope(t *testing.T, e shared.Event, kind string, project uuid.UUID, entity shared.EntityRef) {
	t.Helper()
	sharedtest.WantAll(t, e, map[string]bool{
		"an id":                 e.ID != uuid.UUID{},
		"not its entity's":      e.ID != entity.ID,
		"of " + kind:            e.Type == kind,
		"about its entity":      e.Entity == entity,
		"in acme":               e.WorkspaceID == acme,
		"in its project":        e.ProjectID == project,
		"by alice":              e.ActorID != nil && *e.ActorID == alice,
		"at the write's moment": e.OccurredAt.Equal(clockNow),
	})
}

func wantIssueEvent(t *testing.T, p *recordedEvents, kind string, id uuid.UUID, changes []shared.Change) shared.Event {
	t.Helper()
	if len(p.rows) != 1 {
		t.Fatalf("published %d events, want one %s", len(p.rows), kind)
	}
	e := p.rows[0]
	wantEnvelope(t, e, kind, web, shared.EntityRef{Kind: "issue", ID: id})
	if !reflect.DeepEqual(e.Changes, changes) {
		t.Errorf("changes = %+v\nwant %+v", e.Changes, changes)
	}
	return e
}
func TestIssueCreatedEvent(t *testing.T) {
	for _, full := range []bool{false, true} {
		t.Run(line("full", full), func(t *testing.T) {
			_, w := newCreate()
			p := &recordedEvents{t: t, before: func(e shared.Event) {
				if len(w.issues.versions) != 1 {
					t.Fatalf("create event preceded initial version: len(w.issues.versions) = %d, want 1", len(w.issues.versions))
				}
			}}
			in := domain.NewIssue{Name: "  Fix  "}
			want := []shared.Change{
				{Field: "name", New: evptr("Fix")}, {Field: "description", New: evptr("<p></p>")},
				{Field: "state", New: evptr("Backlog"), NewID: &backlog.ID}, {Field: "priority", New: evptr("none")},
				{Field: "start_date"}, {Field: "target_date"}, {Field: "parent"}, {Field: "sort_order", New: evptr("65535")},
				{Field: "sequence_id", New: evptr("7")}, {Field: "completed_at"},
			}
			if full {
				parent := uuid.NewV7()
				w.issues.others = map[uuid.UUID]domain.Issue{parent: {IssueSummary: domain.IssueSummary{ID: parent, ProjectID: web, SequenceID: 3}}}
				w.project.locked.DefaultAssigneeID = &bob
				in.DescriptionHTML = evptr("<p>Clean</p>")
				in.StateID = &done.ID
				in.Priority = evptr(domain.PriorityUrgent)
				in.StartDate, in.TargetDate = october(18), october(19)
				in.ParentID = &parent
				in.LabelIDs = []uuid.UUID{ui, bug}
				want = []shared.Change{
					{Field: "name", New: evptr("Fix")}, {Field: "description", New: evptr("<p>Clean</p>")},
					{Field: "state", New: evptr("Done"), NewID: &done.ID}, {Field: "priority", New: evptr("urgent")},
					{Field: "start_date", New: evptr("2026-10-18")}, {Field: "target_date", New: evptr("2026-10-19")},
					{Field: "parent", New: evptr("WEB-3"), NewID: &parent}, {Field: "sort_order", New: evptr("95535")},
					{Field: "sequence_id", New: evptr("7")}, {Field: "completed_at", New: evptr("2026-10-17T10:00:00.123456789Z")},
					{Field: "assignees", New: evptr("bob"), NewID: &bob}, {Field: "labels", New: evptr("Bug"), NewID: &bug}, {Field: "labels", New: evptr("UI"), NewID: &ui},
				}
			}
			got, err := eventCreate(w, p).Execute(as(alice), web, in)
			if err != nil {
				t.Fatal(err)
			}
			wantIssueEvent(t, p, "issue.created", got.ID, want)
			if n := eventClockReads(w); n != 1 {
				t.Fatalf("clock reads = %d, want one", n)
			}
		})
	}
}

// Every field of a new work item's row is a change of issue.created, given or
// not, but those the event has itself and the description's text.
func TestIssueCreatedEventSaysEveryFieldOfTheRow(t *testing.T) {
	change := map[string]string{"Name": "name", "DescriptionHTML": "description", "StateID": "state", "Priority": "priority", "StartDate": "start_date",
		"TargetDate": "target_date", "ParentID": "parent", "SortOrder": "sort_order", "SequenceID": "sequence_id", "CompletedAt": "completed_at"}
	leftOut := []string{"ID", "WorkspaceID", "ProjectID", "By", "At", "DescriptionStripped"}
	_, w := newCreate()
	p := &recordedEvents{t: t}
	if _, err := eventCreate(w, p).Execute(as(alice), web, domain.NewIssue{Name: "Fix"}); err != nil {
		t.Fatal(err)
	}
	for field := range reflect.TypeFor[app.IssueRow]().Fields() {
		said := slices.ContainsFunc(p.rows[0].Changes, func(c shared.Change) bool { return c.Field == change[field.Name] })
		if said == slices.Contains(leftOut, field.Name) {
			t.Errorf("%s: said by the event %v; want it said, or left out here", field.Name, said)
		}
	}
}

func TestIssueUpdatedEvent(t *testing.T) {
	_, w, id := newUpdate()
	parent, oldParent := uuid.NewV7(), uuid.NewV7()
	w.issues.issue.ParentID = &oldParent
	w.issues.issue.DescriptionHTML = "<p>Before</p>"
	w.issues.issue.StartDate, w.issues.issue.TargetDate = october(18), october(19)
	w.issues.others = map[uuid.UUID]domain.Issue{parent: {IssueSummary: domain.IssueSummary{ID: parent, ProjectID: web, SequenceID: 9}}, oldParent: {IssueSummary: domain.IssueSummary{ID: oldParent, ProjectID: web, SequenceID: 3}}}
	p := &recordedEvents{t: t}
	_, err := eventUpdate(w, p).Execute(as(alice), id, domain.IssuePatch{Name: evptr("Mend"), DescriptionHTML: evptr("<p>After</p>"), StateID: &done.ID, Priority: evptr(domain.PriorityLow), SortOrder: evptr(0.0), SetStartDate: true, StartDate: october(17), SetTargetDate: true, SetParentID: true, ParentID: &parent, AssigneeIDs: set(carol, bob), LabelIDs: set(ui)})
	if err != nil {
		t.Fatal(err)
	}
	wantIssueEvent(t, p, "issue.updated", id, []shared.Change{
		{Field: "name", Old: evptr("Fix"), New: evptr("Mend")}, {Field: "description", Old: evptr("<p>Before</p>"), New: evptr("<p>After</p>")},
		{Field: "parent", Old: evptr("WEB-3"), New: evptr("WEB-9"), OldID: &oldParent, NewID: &parent},
		{Field: "priority", Old: evptr("high"), New: evptr("low")}, {Field: "state", Old: evptr("Backlog"), New: evptr("Done"), OldID: &backlog.ID, NewID: &done.ID},
		{Field: "start_date", Old: evptr("2026-10-18"), New: evptr("2026-10-17")}, {Field: "target_date", Old: evptr("2026-10-19"), New: evptr("")},
		{Field: "labels", Old: evptr(""), New: evptr("UI"), NewID: &ui}, {Field: "labels", Old: evptr("Bug"), New: evptr(""), OldID: &bug},
		{Field: "assignees", Old: evptr(""), New: evptr("Carol C."), NewID: &carol}, {Field: "assignees", Old: evptr("out"), New: evptr(""), OldID: &out},
		{Field: "sort_order", Old: evptr("65535"), New: evptr("0")},
	})
	if n := eventClockReads(w); n != 1 {
		t.Fatalf("clock reads = %d, want one", n)
	}
}

func TestIssueUpdatedEventEachField(t *testing.T) {
	for _, tt := range []struct {
		name  string
		patch domain.IssuePatch
		want  []shared.Change
	}{
		{"name", domain.IssuePatch{Name: evptr("Mend")}, []shared.Change{{Field: "name", Old: evptr("Fix"), New: evptr("Mend")}}},
		{"priority", domain.IssuePatch{Priority: evptr(domain.PriorityNone)}, []shared.Change{{Field: "priority", Old: evptr("high"), New: evptr("none")}}},
		{"state", domain.IssuePatch{StateID: &done.ID}, []shared.Change{{Field: "state", Old: evptr("Backlog"), New: evptr("Done"), OldID: &backlog.ID, NewID: &done.ID}}},
		{"start date", domain.IssuePatch{SetStartDate: true, StartDate: october(18)}, []shared.Change{{Field: "start_date", Old: evptr(""), New: evptr("2026-10-18")}}},
		{"target date", domain.IssuePatch{SetTargetDate: true, TargetDate: october(19)}, []shared.Change{{Field: "target_date", Old: evptr(""), New: evptr("2026-10-19")}}},
		{"assignees", domain.IssuePatch{AssigneeIDs: set(bob, carol)}, []shared.Change{{Field: "assignees", Old: evptr(""), New: evptr("Carol C."), NewID: &carol}, {Field: "assignees", Old: evptr("out"), New: evptr(""), OldID: &out}}},
		{"labels", domain.IssuePatch{LabelIDs: set(ui)}, []shared.Change{{Field: "labels", Old: evptr(""), New: evptr("UI"), NewID: &ui}, {Field: "labels", Old: evptr("Bug"), New: evptr(""), OldID: &bug}}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			_, w, id := newUpdate()
			p := &recordedEvents{t: t}
			if _, err := eventUpdate(w, p).Execute(as(alice), id, tt.patch); err != nil {
				t.Fatal(err)
			}
			wantIssueEvent(t, p, "issue.updated", id, tt.want)
		})
	}
}

func TestIssueUpdatedEventSortOrder(t *testing.T) {
	_, w, id := newUpdate()
	p := &recordedEvents{t: t}
	uc := eventUpdate(w, p)
	seen := map[uuid.UUID]bool{}
	for _, tt := range []struct {
		old, new         float64
		oldText, newText string
	}{{65535, 0, "65535", "0"}, {0, 1, "0", "1"}, {1, math.Nextafter(1, 2), "1", "1.0000000000000002"}} {
		p.rows = nil
		if _, err := uc.Execute(as(alice), id, domain.IssuePatch{SortOrder: &tt.new}); err != nil {
			t.Fatal(err)
		}
		e := wantIssueEvent(t, p, "issue.updated", id, []shared.Change{{Field: "sort_order", Old: &tt.oldText, New: &tt.newText}})
		if seen[e.ID] {
			t.Fatal("continuous writes reused event identity")
		}
		seen[e.ID] = true
	}
	if len(w.issues.activities) != 0 {
		t.Fatalf("sort-only event added activity: len(w.issues.activities) = %d, want 0", len(w.issues.activities))
	}
}

func TestIssueUpdatedEventDescriptionWindow(t *testing.T) {
	for _, elapsed := range []time.Duration{599 * time.Second, 600 * time.Second, 600*time.Second + time.Microsecond} {
		t.Run(line("elapsed", elapsed), func(t *testing.T) {
			_, w, id := newUpdate()
			w.issues.issue.DescriptionHTML = "<p>Old</p>"
			versionID := uuid.NewV7()
			w.issues.versions = []domain.DescriptionVersion{{ID: versionID, OwnedByID: alice, LastSavedAt: clockNow.Add(-elapsed)}}
			p := &recordedEvents{t: t, before: func(e shared.Event) {
				v := w.issues.versions[len(w.issues.versions)-1]
				if v.HTML != "<p>New</p>" {
					t.Fatalf(`published before description version: v.HTML = %q, want "<p>New</p>"`, v.HTML)
				}
			}}
			if _, err := eventUpdate(w, p).Execute(as(alice), id, domain.IssuePatch{DescriptionHTML: evptr("<p>New</p>")}); err != nil {
				t.Fatal(err)
			}
			wantIssueEvent(t, p, "issue.updated", id, []shared.Change{{Field: "description", Old: evptr("<p>Old</p>"), New: evptr("<p>New</p>")}})
			if merged := w.issues.versions[len(w.issues.versions)-1].ID == versionID; merged != (elapsed <= 600*time.Second) {
				t.Fatalf("version merged=%v at %s", merged, elapsed)
			}
		})
	}
}

func TestIssueUpdatedEventNoop(t *testing.T) {
	for _, tt := range []struct {
		name  string
		patch domain.IssuePatch
	}{
		{"noop", domain.IssuePatch{Name: evptr("Fix")}},
		{"same sort", domain.IssuePatch{SortOrder: evptr(65535.0)}},
		{"same HTML", domain.IssuePatch{DescriptionHTML: evptr("<p>Old</p>")}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			_, w, id := newUpdate()
			w.issues.issue.DescriptionHTML = "<p>Old</p>"
			p := &recordedEvents{t: t}
			if _, err := eventUpdate(w, p).Execute(as(alice), id, tt.patch); err != nil {
				t.Fatal(err)
			}
			if len(p.rows) != 0 {
				t.Fatalf("events=%+v, want none", p.rows)
			}
		})
	}
}

func TestIssueCreatedEventUniqueAndFailures(t *testing.T) {
	seen := map[uuid.UUID]bool{}
	for range 3 {
		_, w := newCreate()
		p := &recordedEvents{t: t}
		got, err := eventCreate(w, p).Execute(as(alice), web, domain.NewIssue{Name: "Fix"})
		if err != nil {
			t.Fatal(err)
		}
		if len(p.rows) != 1 {
			t.Fatalf("missing create event: len(p.rows) = %d, want 1", len(p.rows))
		}
		e := p.rows[0]
		if e.ID == (uuid.UUID{}) || e.ID == got.ID || seen[e.ID] {
			t.Fatalf("invalid or reused event ID: e.ID = %+v; got.ID = %+v; seen[e.ID] = %t", e.ID, got.ID, seen[e.ID])
		}
		seen[e.ID] = true
	}
	for _, create := range []bool{false, true} {
		t.Run(line("create", create), func(t *testing.T) {
			_, w, id := newUpdate()
			p := &recordedEvents{t: t, fail: errDisk}
			var err error
			if create {
				_, w = newCreate()
				_, err = eventCreate(w, p).Execute(as(alice), web, domain.NewIssue{Name: "Fix"})
			} else {
				_, err = eventUpdate(w, p).Execute(as(alice), id, domain.IssuePatch{Name: evptr("Mend")})
			}
			if !errors.Is(err, errDisk) {
				t.Fatalf("publisher failure lost: %v", err)
			}
		})
	}
	for _, create := range []bool{false, true} {
		t.Run(line("version fails create", create), func(t *testing.T) {
			_, w, id := newUpdate()
			if create {
				_, w = newCreate()
			}
			w.log.fail = "InsertDescriptionVersion"
			p := &recordedEvents{t: t}
			var err error
			if create {
				_, err = eventCreate(w, p).Execute(as(alice), web, domain.NewIssue{Name: "Fix"})
			} else {
				_, err = eventUpdate(w, p).Execute(as(alice), id, domain.IssuePatch{DescriptionHTML: evptr("<p>New</p>")})
			}
			if !errors.Is(err, errDisk) || len(p.rows) != 0 {
				t.Fatalf("version failure=%v published=%d", err, len(p.rows))
			}
		})
	}
}

func eventClockReads(w *world) int {
	n := 0
	for _, call := range w.log.calls {
		if call == "Now" {
			n++
		}
	}
	return n
}

func TestIssueUpdatedEventParent(t *testing.T) {
	for _, remove := range []bool{false, true} {
		t.Run(line("remove", remove), func(t *testing.T) {
			_, w, id := newUpdate()
			parent := uuid.NewV7()
			w.issues.others = map[uuid.UUID]domain.Issue{parent: {IssueSummary: domain.IssueSummary{ID: parent, ProjectID: web, SequenceID: 3}}}
			patch := domain.IssuePatch{SetParentID: true, ParentID: &parent}
			want := []shared.Change{{Field: "parent", Old: evptr(""), New: evptr("WEB-3"), NewID: &parent}}
			if remove {
				w.issues.issue.ParentID = &parent
				patch.ParentID = nil
				want = []shared.Change{{Field: "parent", Old: evptr("WEB-3"), New: evptr(""), OldID: &parent}}
			}
			p := &recordedEvents{t: t}
			if _, err := eventUpdate(w, p).Execute(as(alice), id, patch); err != nil {
				t.Fatal(err)
			}
			wantIssueEvent(t, p, "issue.updated", id, want)
		})
	}
}
