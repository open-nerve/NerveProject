package app

import (
	"context"
	"errors"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/planning/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// archivedSprint is sprintWorld with Sprint archived.
func archivedSprint(t *testing.T) *lockWorld {
	w := sprintWorld(t)
	c := w.cycles[lockCycle]
	archived := time.Date(2026, 11, 6, 0, 0, 0, 0, time.UTC)
	c.ArchivedAt = &archived
	w.cycles[lockCycle] = c
	return w
}

// A write of a cycle or a module publishes its one event in the write's transaction, after its last write and before
// the transaction ends (M8 P2a spec 2.5, R14): its creation, its change, its unarchive. The event names the cycle or
// the module, its workspace and project, the caller, and the moment the write read once and stamped, on a clock that
// moves at each read (ticking); a change carries the fields it changes (CycleChanges, ModuleChanges), the others none
// (R3). A publication that fails fails the write: the transaction ends with its error, which rolls the write back.
func TestCycleAndModuleWritesPublish(t *testing.T) {
	editor := shared.WithActor(context.Background(), shared.Actor{UserID: lockEditor})
	type written struct {
		id      uuid.UUID
		stamped time.Time
	}
	for _, tt := range []struct {
		name, kind, entity, last string // last: the write before the publication
		world                    func(t *testing.T) *lockWorld
		write                    func(t *testing.T, w *lockWorld, events shared.EventPublisher) (written, error)
		changes                  []shared.Change
	}{
		{"a cycle's creation", "planning.cycle_created", "cycle", "CreateCycle", sprintWorld,
			func(t *testing.T, w *lockWorld, events shared.EventPublisher) (written, error) {
				uc := NewCreateCycle(CreateCycleDeps{Locks: w.locks(), Cycles: w, Clock: ticking{w}, Events: events})
				got, err := uc.Execute(editor, lockProject, domain.NewCycle{Name: "Next"})
				return written{got.ID, got.UpdatedAt}, err
			}, nil},
		{"a cycle's change", "planning.cycle_updated", "cycle", "UpdateCycle", sprintWorld,
			func(t *testing.T, w *lockWorld, events shared.EventPublisher) (written, error) {
				uc := NewUpdateCycle(UpdateCycleDeps{Locks: w.locks(), Cycles: w, Clock: ticking{w}, Events: events})
				got, err := uc.Execute(editor, lockCycle, domain.CyclePatch{Name: str(" Sprint 2 "), SetEnd: true, End: date(t, "2026-11-20"), SortOrder: ptrTo(-1.0)})
				return written{got.ID, got.UpdatedAt}, err
			}, []shared.Change{{Field: "name", Old: str("Sprint"), New: str("Sprint 2")}, {Field: "end_date", Old: str("2026-11-13"), New: str("2026-11-20")},
				{Field: "sort_order", Old: str("5"), New: str("-1")}}},
		{"a cycle's unarchive", "planning.cycle_unarchived", "cycle", "SetCycleArchived false", archivedSprint,
			func(t *testing.T, w *lockWorld, events shared.EventPublisher) (written, error) {
				got, err := NewUnarchiveCycle(ArchiveCycleDeps{Locks: w.locks(), Cycles: w, Clock: ticking{w}, Events: events}).Execute(editor, lockCycle)
				return written{got.ID, got.UpdatedAt}, err
			}, nil},
		{"a module's creation", "planning.module_created", "module", "InsertModuleMembers", changeWorld,
			func(t *testing.T, w *lockWorld, events shared.EventPublisher) (written, error) {
				uc := NewCreateModule(CreateModuleDeps{Locks: w.locks(), Roles: w, Modules: w, Clock: ticking{w}, Events: events})
				got, err := uc.Execute(editor, lockProject, domain.NewModule{Name: "Billing", MemberIDs: []uuid.UUID{changeNew}})
				return written{got.ID, got.UpdatedAt}, err
			}, nil},
		{"a module's change", "planning.module_updated", "module", "InsertModuleMembers", changeWorld,
			func(t *testing.T, w *lockWorld, events shared.EventPublisher) (written, error) {
				uc := NewUpdateModule(UpdateModuleDeps{Locks: w.locks(), Roles: w, Modules: w, Clock: ticking{w}, Events: events})
				got, err := uc.Execute(editor, lockModule, domain.ModulePatch{Name: str("Auth 2"), Status: ptrTo(domain.ModuleInProgress), SetLeadID: true,
					LeadID: &changeAdmin, MemberIDs: &[]uuid.UUID{changeLeft, changeNew}})
				return written{got.ID, got.UpdatedAt}, err
			}, []shared.Change{{Field: "name", Old: str("Auth"), New: str("Auth 2")}, {Field: "status", Old: str("planned"), New: str("in-progress")},
				{Field: "lead_id", OldID: &changeLeft, NewID: &changeAdmin}, {Field: "member_ids", NewID: &changeNew}, {Field: "member_ids", OldID: &changeKept}}},
		{"a module's unarchive", "planning.module_unarchived", "module", "SetModuleArchived false",
			func(*testing.T) *lockWorld { return archiveWorld(domain.ModuleCompleted, true).lockWorld },
			func(t *testing.T, w *lockWorld, events shared.EventPublisher) (written, error) {
				d := ArchiveModuleDeps{Locks: w.locks(), Modules: &moduleArchives{lockWorld: w}, Clock: ticking{w}, Events: events}
				got, err := NewUnarchiveModule(d).Execute(editor, lockModule)
				return written{got.ID, got.UpdatedAt}, err
			}, nil},
	} {
		for _, refusal := range []error{nil, errors.New("a subscriber failed")} {
			w := tt.world(t)
			read := w.now
			events := &deletionEvents{lockWorld: w, refusal: refusal}
			got, err := tt.write(t, w, events)
			if want := []string{tt.last, "Publish " + tt.kind, "End", "Leave"}; len(w.calls) < 4 || !slices.Equal(w.calls[len(w.calls)-4:], want) {
				t.Errorf("%s: calls %q, want them to end %q", tt.name, w.calls, want)
			}
			if refusal != nil {
				if !errors.Is(err, refusal) {
					t.Errorf("%s: %v, want the publication's error", tt.name, err)
				}
				continue
			}
			if err != nil || len(events.published) != 1 {
				t.Fatalf("%s: %v, published %+v; want the one event", tt.name, err, events.published)
			}
			e, by := events.published[0], lockEditor
			want := shared.Event{ID: e.ID, Type: tt.kind, OccurredAt: e.OccurredAt, WorkspaceID: lockWorkspace, ProjectID: lockProject, ActorID: &by,
				Entity: shared.EntityRef{Kind: tt.entity, ID: got.id}, Changes: tt.changes}
			if e.ID == uuid.Nil() || !e.OccurredAt.Equal(read) || !got.stamped.Equal(read) || !reflect.DeepEqual(e, want) {
				t.Errorf("%s: published %+v\nwant %+v at %v, the one reading, which the write stamped (%v)", tt.name, e, want, read, got.stamped)
			}
		}
	}
}

// A change of nothing writes nothing and so publishes nothing: it returns before its write (M8 P2a spec 2.5, R4) — a
// cycle's fields given as they are, a module's members named in another order. An unarchive of one not archived is
// the same (TestArchiveCycleRefusesAndRepeats, TestArchiveModuleRefusesAndRepeats).
func TestAChangeOfNothingPublishesNothing(t *testing.T) {
	editor := shared.WithActor(context.Background(), shared.Actor{UserID: lockEditor})
	w := sprintWorld(t)
	events := &deletionEvents{lockWorld: w}
	cycles := NewUpdateCycle(UpdateCycleDeps{Locks: w.locks(), Cycles: w, Clock: w, Events: events})
	if _, err := cycles.Execute(editor, lockCycle, domain.CyclePatch{Name: str("Sprint"), SortOrder: ptrTo(5.0)}); err != nil ||
		len(events.published) != 0 || len(w.updated) != 0 {
		t.Errorf("a cycle's: %v, published %+v, stored %+v; want neither", err, events.published, w.updated)
	}
	w = changeWorld(t)
	events = &deletionEvents{lockWorld: w}
	modules := NewUpdateModule(UpdateModuleDeps{Locks: w.locks(), Roles: w, Modules: w, Clock: w, Events: events})
	if _, err := modules.Execute(editor, lockModule, domain.ModulePatch{Status: ptrTo(domain.ModulePlanned), MemberIDs: &[]uuid.UUID{changeLeft, changeKept}}); err != nil ||
		len(events.published) != 0 || len(w.updatedModules) != 0 {
		t.Errorf("a module's: %v, published %+v, stored %+v; want neither", err, events.published, w.updatedModules)
	}
}
