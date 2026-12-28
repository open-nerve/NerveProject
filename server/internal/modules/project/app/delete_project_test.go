package app_test

import (
	"context"
	"fmt"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// newDelete is DeleteProject over newWrites' fakes, its clock logged.
func newDelete() (*app.DeleteProject, *writeFixture) {
	f := newWrites()
	return app.NewDeleteProject(app.DeleteProjectDeps{Projects: f.store, Events: f.events, Locks: f.locks(), Tx: f.tx, Clock: clockAt{clockNow, f.log}}), f
}

// deleted are the steps of bob's deletion of project: the locks, the
// decision, the clock, the five steps on that project alone, then its
// transactional event.
func deleted(project uuid.UUID) []string {
	return slices.Concat(decided(bob, project, domain.ActionDelete), []string{"Now"},
		deletionSteps(acme.ID, project.String(), bob, clockNow),
		[]string{fmt.Sprintf("Publish project.deleted %s by %s at %s", project, bob, clockNow.Format(timeFormat))})
}

// DeleteProject, in one transaction and in the order of M3 design 3.6,
// takes the project's locks, decides, reads the clock, then runs the steps a
// workspace's deletion runs, on the project alone, of the workspace its
// lock read, and last publishes its deletion event by the caller at that
// one moment. An archived project is deleted as any other.
func TestDeleteProject(t *testing.T) {
	for _, project := range []uuid.UUID{webID, opsID} {
		uc, f := newDelete()
		if err := uc.Execute(as(bob), project); err != nil {
			t.Errorf("Execute(%s) = %v", project, err)
		}
		sharedtest.WantWrites(t, f.log.calls, deleted(project)...)
		if len(f.events.events) != 1 {
			t.Fatal("event count", f.events.events)
		}
		e := f.events.events[0]
		if e.ID == (uuid.UUID{}) || e.Type != "project.deleted" || e.Entity != (shared.EntityRef{Kind: "project", ID: project}) || e.ProjectID != project || e.WorkspaceID != acme.ID || e.ActorID == nil || *e.ActorID != bob || !e.OccurredAt.Equal(clockNow) || len(e.Changes) != 0 {
			t.Fatalf("event=%+v", e)
		}
	}
}

// Refusals, each in its place, and nothing deleted: no caller, before the
// transaction; a project not there, or not visible: 404; a project member:
// the Authorizer's 403.
func TestDeleteProjectRefuses(t *testing.T) {
	tests := []struct {
		name  string
		ctx   context.Context
		id    uuid.UUID
		want  error
		steps []string // how far it got (outcome)
	}{
		{"no caller", context.Background(), webID, shared.Unauthenticated(), nil},
		{"no project", as(bob), uuid.Nil(), domain.ErrNotFound, underTheLock},
		{"not seen", as(erin), webID, domain.ErrNotFound, underTheLock},
		{"a project member", as(alice), webID, shared.Forbidden(), underTheLock},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			uc, f := newDelete()
			outcome{tt.name, tt.want, tt.steps}.check(t, uc.Execute(tt.ctx, tt.id), f)
			if len(f.events.events) != 0 {
				t.Fatal("refusal published", f.events.events)
			}
		})
	}
}

// Every port's failure comes back as itself, the commit's too, after the
// calls before it and none after.
func TestDeleteProjectReturnsEachFailure(t *testing.T) {
	all := deleted(webID)
	tests := []struct {
		name string
		fail func(f *writeFixture)
		at   string // where it stopped, as lockPath.Stopped has it
	}{
		{"the lock", func(f *writeFixture) { f.store.errs = map[string]error{"LockProject": errDisk} }, sharedtest.UnderTheLock},
		{"the decision", func(f *writeFixture) { f.auth.errs = map[grantKey]error{{bob, acme.ID}: errDisk} }, sharedtest.UnderTheLock},
		{"the projects", func(f *writeFixture) { f.store.errs = map[string]error{"DeleteProjects": errDisk} }, "DeleteProjects"},
		{"the members", func(f *writeFixture) { f.store.errs = map[string]error{"DeleteProjectMembers": errDisk} }, "DeleteProjectMembers"},
		{"the display settings", func(f *writeFixture) { f.store.errs = map[string]error{"DeleteProjectPreferences": errDisk} },
			"DeleteProjectPreferences"},
		{"the states", func(f *writeFixture) { f.store.errs = map[string]error{"DeleteStates": errDisk} }, "DeleteStates"},
		{"the labels", func(f *writeFixture) { f.store.errs = map[string]error{"DeleteLabels": errDisk} }, "DeleteLabels"},
		{"the event", func(f *writeFixture) { f.events.err = errDisk }, "Publish"},
		{"the commit", func(f *writeFixture) { f.tx.commitErr = errDisk }, "Publish"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			uc, f := newDelete()
			tt.fail(f)
			outcome{tt.name, errDisk, lockPath.Stopped(all, tt.at)}.check(t, uc.Execute(as(bob), webID), f)
		})
	}
}

// The fake logs through the transaction-aware common call log.
type fakeProjectEvents struct {
	log    *callLog
	events []shared.Event
	err    error
}

func (f *fakeProjectEvents) Publish(ctx context.Context, e shared.Event) error {
	f.log.add(ctx, "Publish %s %s by %s at %s", e.Type, e.ProjectID, *e.ActorID, e.OccurredAt.Format(timeFormat))
	f.events = append(f.events, e)
	return f.err
}
