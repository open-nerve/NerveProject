package app_test

import (
	"errors"
	"fmt"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// projectWritten is what a write of a project over the fakes did: its answer, the calls it made, what it published,
// the project it wrote and the moment it stamped there, as the fakes stored it.
type projectWritten struct {
	err       error
	calls     []string
	published []shared.Event
	project   uuid.UUID
	stamped   time.Time
}

// newWritten is the write uc did of project over f's fakes, its answer err.
func newWritten(err error, f *writeFixture, project uuid.UUID) projectWritten {
	return projectWritten{err, f.log.calls, f.events.events, project, f.store.projects[project].updated}
}

// A creation of a project, a change of one and an unarchive of an archived one each publish its one event in the
// write's transaction, after the write (M8 P2a spec 2.6, R14): the creation's after its rows and its cover's binding,
// before it is read back; the change's once it is read back, its fields as read before and after it in the
// transaction (domain.ProjectChanges), web's none, false and zero before; the unarchive's after archived_at is
// cleared. The event names the project, its workspace, the caller and the moment the write stamped: on a clock that
// moves at each read, its second reading, the first checking the caller's credential. Only the change carries
// changes (R3). A publication that fails fails the write, and nothing of its transaction runs after it.
func TestProjectWritesPublish(t *testing.T) {
	written := now.Add(time.Second)
	for _, tt := range []struct {
		name, kind string
		by         uuid.UUID
		before     []string // the prefixes of the calls just before the publication
		after      string   // the prefix of the call just after it
		left       []string // the calls after it when it fails: the gate's, outside the transaction
		changes    []shared.Change
		write      func(refusal error) projectWritten
	}{
		{"a creation", "project.created", alice, []string{"CreateStates "}, "GetProject ", nil, nil, func(refusal error) projectWritten {
			_, f := newCreate()
			clock := &tickingClock{at: now, log: f.log}
			f.events.err = refusal
			uc := app.NewCreateProject(app.CreateProjectDeps{Workspaces: f.workspaces, Members: f.members, Projects: f.projects, Auth: f.auth,
				Tx: f.tx, Clock: clock, Caller: imageCaller{f.log}, Bindings: noProjectImages{clock}, Images: noProjectImages{}, Events: f.events})
			_, err := uc.Execute(as(alice), "acme", domain.NewProject{Name: "Web", Identifier: "WEB"})
			if f.projects.project == nil {
				return projectWritten{err: err, calls: f.log.calls}
			}
			return projectWritten{err, f.log.calls, f.events.events, f.projects.project.ID, f.projects.project.Now}
		}},
		{"a change", "project.updated", bob, []string{"UpdateProject ", "GetProject "}, "Leave ", []string{fmt.Sprintf("Leave [%s]", webID)},
			[]shared.Change{{Field: "name", Old: ptr(""), New: ptr("Site")}, {Field: "project_lead_id", NewID: &alice},
				{Field: "cycle_view", Old: ptr("false"), New: ptr("true")}},
			func(refusal error) projectWritten {
				f := newWrites()
				clock := &tickingClock{at: now, log: f.log}
				f.events.err = refusal
				uc := app.NewUpdateProject(app.UpdateProjectDeps{Projects: f.store, Locks: f.locks(), Tx: f.tx, Clock: clock, Caller: imageCaller{f.log},
					Gate: imageGate{f.log}, Bindings: noProjectImages{clock}, Images: noProjectImages{}, Events: f.events})
				_, err := uc.Execute(as(bob), webID, domain.ProjectPatch{Name: ptr("Site"), SetLead: true, LeadID: &alice, CycleView: ptr(true)})
				return newWritten(err, f, webID)
			}},
		{"an unarchive of an archived project", "project.unarchived", bob, []string{"SetArchived "}, "GetProject ", nil, nil,
			func(refusal error) projectWritten {
				f := newWrites()
				clock := &tickingClock{at: now, log: f.log}
				f.events.err = refusal
				uc := app.NewUnarchiveProject(app.ArchiveProjectDeps{Projects: f.store, Locks: f.locks(), Tx: f.tx, Clock: clock, Caller: imageCaller{f.log},
					Images: noProjectImages{}, Events: f.events})
				_, err := uc.Execute(as(bob), opsID)
				return newWritten(err, f, opsID)
			}},
	} {
		for _, refusal := range []error{nil, errors.New("a subscriber failed")} {
			got := tt.write(refusal)
			publication := fmt.Sprintf("Publish %s %s by %s at %s", tt.kind, got.project, tt.by, written.Format(timeFormat))
			i := slices.Index(got.calls, publication)
			if i < len(tt.before) || !hasPrefixes(got.calls[i-len(tt.before):i], tt.before) {
				t.Errorf("%s: calls %q; want %q just after calls %q", tt.name, got.calls, publication, tt.before)
				continue
			}
			if refusal != nil {
				if !errors.Is(got.err, refusal) || !slices.Equal(got.calls[i+1:], tt.left) {
					t.Errorf("%s: %v, calls after the publication %q; want the publication's error, then %q", tt.name, got.err, got.calls[i+1:], tt.left)
				}
				continue
			}
			if got.err != nil || len(got.calls) == i+1 || !strings.HasPrefix(got.calls[i+1], tt.after) || len(got.published) != 1 {
				t.Fatalf("%s: %v, calls %q, published %+v; want the one event, then %q", tt.name, got.err, got.calls, got.published, tt.after)
			}
			e, by := got.published[0], tt.by
			want := shared.Event{ID: e.ID, Type: tt.kind, OccurredAt: e.OccurredAt, WorkspaceID: acme.ID, ProjectID: got.project, ActorID: &by,
				Entity: shared.EntityRef{Kind: "project", ID: got.project}, Changes: tt.changes}
			if e.ID == uuid.Nil() || !e.OccurredAt.Equal(written) || !got.stamped.Equal(written) || !reflect.DeepEqual(e, want) {
				t.Errorf("%s: published %+v\nwant %+v at %v, the second reading, which the write stamped (%v)", tt.name, e, want, written, got.stamped)
			}
		}
	}
}

// hasPrefixes reports whether each of calls starts with its prefix.
func hasPrefixes(calls, prefixes []string) bool {
	for n, prefix := range prefixes {
		if !strings.HasPrefix(calls[n], prefix) {
			return false
		}
	}
	return true
}

// A change of a project that changes none of its fields still writes it, its last change stamped, but publishes
// nothing (M8 P2a spec 2.6, R4): none given; web's lead cleared, which it has none of, and its cycles turned off, off
// already. So does an unarchive of a project not archived: web is written unarchived, and nothing is published.
func TestAProjectWriteOfNothingPublishesNothing(t *testing.T) {
	for _, p := range []domain.ProjectPatch{{}, {SetLead: true, CycleView: ptr(false)}} {
		uc, f := newUpdate()
		if _, err := uc.Execute(as(bob), webID, p); err != nil || len(f.events.events) != 0 ||
			!slices.ContainsFunc(f.log.calls, func(call string) bool { return strings.HasPrefix(call, "UpdateProject ") }) {
			t.Errorf("a change of %+v: %v, published %+v, calls %q; want it written and nothing published", p, err, f.events.events, f.log.calls)
		}
	}
	uc, f := newArchive(false)
	if _, err := uc.Execute(as(bob), webID); err != nil || len(f.events.events) != 0 || !slices.Contains(f.log.calls,
		fmt.Sprintf("SetArchived %s false by %s at %s", webID, bob, clockNow.Format(timeFormat))) {
		t.Errorf("an unarchive of web: %v, published %+v, calls %q; want it written and nothing published", err, f.events.events, f.log.calls)
	}
}
