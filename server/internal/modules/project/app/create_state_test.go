package app_test

import (
	"context"
	"maps"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// newCreateState is CreateState over newStates' fakes, its clock logged.
func newCreateState() (*app.CreateState, *writeFixture, *fakeStates) {
	f, s := newStates()
	return app.NewCreateState(f.locks(), s, f.tx, clockAt{clockNow, f.log}), f, s
}

// review is the state the tests create: QA in the completed group, with a
// description, a name no state of web or ops has.
var review = domain.StateCreate{Name: "QA", Color: "#0EA5E9", Group: domain.GroupCompleted, Description: "Checked by QA"}

// stateCreated are the steps of user's creation of in in project at
// sequence: its locks and decision, the greatest sequence, the clock, the
// insert of the state at sequence, never the default, by user at that time.
func stateCreated(user, project uuid.UUID, in domain.StateCreate, sequence float64) []string {
	return append(decided(user, project, domain.ActionStateCreate), "GreatestSequence "+project.String(), "Now",
		"CreateState "+stateRow(app.StateRow{WorkspaceID: acme.ID, ProjectID: project, CreatedBy: user, Now: clockNow,
			State: domain.NewState{Name: in.Name, Color: in.Color, Group: in.Group, Description: in.Description, Sequence: sequence}}))
}

// CreateState, in one transaction and in the order of M3 design 3.6, locks
// the project, decides, reads the greatest sequence of its states and the
// clock, then inserts the state 15000 after it, by the caller at that time;
// it answers the state as stored, the time to the microsecond: web's after
// its Cancelled, 70000; archived ops's, as any other's (3.19), after its
// Backlog, 30000; and ops's, its states gone, at 65535. A second state
// comes 15000 after the first: each creation reads the greatest sequence
// again. The use case makes each state's id: a second state's differs from
// the first's, and neither is the nil id, the project's, or a state's the
// fixture had.
func TestCreateState(t *testing.T) {
	for _, tt := range []struct {
		name     string
		project  uuid.UUID
		set      func(s *fakeStates)
		sequence float64
	}{
		{"web", webID, nil, 70000},
		{"archived ops", opsID, nil, 30000},
		{"ops without states", opsID, func(s *fakeStates) { delete(s.states, opsBacklog) }, 65535},
	} {
		t.Run(tt.name, func(t *testing.T) {
			uc, f, s := newCreateState()
			if tt.set != nil {
				tt.set(s)
			}
			before := maps.Clone(s.states)
			got, err := uc.Execute(as(bob), tt.project, review)
			stored := s.states[got.ID]
			want := domain.State{ID: got.ID, WorkspaceID: acme.ID, ProjectID: tt.project, Name: "QA", Description: "Checked by QA", Color: "#0EA5E9",
				Group: domain.GroupCompleted, Sequence: tt.sequence, CreatedAt: now, UpdatedAt: now}
			if err != nil || got != want || stored != want {
				t.Errorf("Execute() = %+v, %v, stored %+v; want %+v", got, err, stored, want)
			}
			sharedtest.WantWrites(t, f.log.calls, stateCreated(bob, tt.project, review, tt.sequence)...)
			second := review
			second.Name = "QA again"
			again, err := uc.Execute(as(bob), tt.project, second)
			if err != nil || again.ID == got.ID || again.Sequence != tt.sequence+15000 {
				t.Errorf("a second state = %s at %v, %v; want another id than the first's, %s, at %v", again.ID, again.Sequence, err, got.ID,
					tt.sequence+15000)
			}
			for _, id := range []uuid.UUID{got.ID, again.ID} {
				if _, had := before[id]; had || id == uuid.Nil() || id == tt.project {
					t.Errorf("a state created as %s; want a new id: not the nil id, the project's or a state's the fixture had", id)
				}
			}
		})
	}
}

// Refusals, each in its place, and no state stored: no caller, and values
// the domain refuses, before the transaction; a project that is not there,
// a workspace or project deleted while its lock waited, a project moved
// meanwhile, and a caller who does not see the project, each
// project.not_found; a member, the Authorizer's 403. A name another state
// of the project has is the store's project.state_name_taken, after the
// insert. The state answered for another id is the write's own error.
func TestCreateStateRefuses(t *testing.T) {
	taken := review
	taken.Name = "Review"
	for _, tt := range []struct {
		name    string
		ctx     context.Context
		project uuid.UUID
		in      domain.StateCreate
		set     func(f *writeFixture, s *fakeStates)
		want    error
		steps   []string // how far it got (outcome)
	}{
		{"no caller", context.Background(), webID, review, nil, shared.Unauthenticated(), nil},
		{"the triage group", as(bob), webID, domain.StateCreate{Name: "Intake", Color: "#000", Group: domain.GroupTriage}, nil,
			shared.Invalid(shared.FieldError{Field: "group", Code: shared.FieldNotAllowed}), nil},
		{"no project", as(bob), uuid.Nil(), review, nil, domain.ErrNotFound, underTheLock},
		{"acme deleted while its lock waited", as(bob), webID, review, func(f *writeFixture, _ *fakeStates) { f.workspaces.gone = true },
			domain.ErrNotFound, underTheLock},
		{"web deleted while its lock waited", as(bob), webID, review, func(f *writeFixture, _ *fakeStates) { f.store.deleted = true },
			domain.ErrNotFound, underTheLock},
		{"web moved to another workspace", as(bob), webID, review, func(f *writeFixture, _ *fakeStates) { f.store.moved = uuid.NewV7() },
			domain.ErrNotFound, underTheLock},
		{"a caller who does not see web", as(erin), webID, review, nil, domain.ErrNotFound, underTheLock},
		{"a member", as(alice), webID, review, nil, shared.Forbidden(), underTheLock},
		{"a name web's Review has", as(bob), webID, taken, nil, domain.ErrStateNameTaken, stateCreated(bob, webID, taken, 70000)},
		{"the state answered for another id", as(bob), webID, review, func(_ *writeFixture, s *fakeStates) { s.changedAs = uuid.NewV7() },
			nil, stateCreated(bob, webID, review, 70000)},
	} {
		t.Run(tt.name, func(t *testing.T) {
			uc, f, s := newCreateState()
			if tt.set != nil {
				tt.set(f, s)
			}
			before := maps.Clone(s.states)
			_, err := uc.Execute(tt.ctx, tt.project, tt.in)
			outcome{tt.name, tt.want, tt.steps}.check(t, err, f)
			if tt.name != "the state answered for another id" && !maps.Equal(s.states, before) {
				t.Errorf("the states after the refusal: %v; want them as they were, %v", s.states, before)
			}
		})
	}
}

// Every port's failure comes back as itself, the commit's too, after the
// calls before it and none after.
func TestCreateStateReturnsEachFailure(t *testing.T) {
	all := stateCreated(bob, webID, review, 70000)
	fail := func(method string) func(f *writeFixture) {
		return func(f *writeFixture) { f.store.errs = map[string]error{method: errDisk} }
	}
	for _, tt := range []struct {
		name string
		fail func(f *writeFixture)
		at   string // where it stopped, as lockPath.Stopped has it
	}{
		{"the project's workspace", fail("FindProject"), sharedtest.UnderTheLock},
		{"the workspace's lock", func(f *writeFixture) { f.workspaces.err = errDisk }, sharedtest.UnderTheLock},
		{"the project's lock", fail("LockProject"), sharedtest.UnderTheLock},
		{"the decision", func(f *writeFixture) { f.auth.errs[grantKey{bob, acme.ID}] = errDisk }, sharedtest.UnderTheLock},
		{"the greatest sequence", fail("GreatestSequence"), "GreatestSequence"},
		{"the insert", fail("CreateState"), "CreateState"},
		{"the commit", func(f *writeFixture) { f.tx.commitErr = errDisk }, "CreateState"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			uc, f, _ := newCreateState()
			tt.fail(f)
			_, err := uc.Execute(as(bob), webID, review)
			outcome{tt.name, errDisk, lockPath.Stopped(all, tt.at)}.check(t, err, f)
		})
	}
}
