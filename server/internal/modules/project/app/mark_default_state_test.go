package app_test

import (
	"context"
	"fmt"
	"maps"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// newMarkDefaultState is MarkDefaultState over newStates' fakes, its clock
// logged.
func newMarkDefaultState() (*app.MarkDefaultState, *writeFixture, *fakeStates) {
	f, s := newStates()
	return app.NewMarkDefaultState(f.locks(), s, f.tx, clockAt{clockNow, f.log}), f, s
}

// defaultMarked are the steps of user's making the state id of project its
// default: its locks and decision, the clock, the two statements by user at
// that time.
func defaultMarked(user, id, project uuid.UUID) []string {
	return append(decided(user, project, domain.ActionStateMarkDefault), "Now",
		fmt.Sprintf("MarkDefaultState %s %s by %s at %s", project, id, user, clockNow.Format(timeFormat)))
}

// MarkDefaultState, in one transaction and in the order of M3 design 3.6
// and 3.17, locks the state's project, decides, reads the clock, then makes
// the state the default by the caller at that time, the project's default
// before it the default no longer: Todo becomes web's, and Backlog is no
// longer. Backlog made web's default again stays it; ops, archived, has
// its default made as any other's (3.19).
func TestMarkDefaultState(t *testing.T) {
	for _, tt := range []struct {
		name    string
		id      uuid.UUID
		project uuid.UUID
		was     uuid.UUID // the project's default before
	}{
		{"Todo", webTodo, webID, webBacklog},
		{"Backlog again", webBacklog, webID, webBacklog},
		{"archived ops's Backlog", opsBacklog, opsID, opsBacklog},
	} {
		t.Run(tt.name, func(t *testing.T) {
			uc, f, s := newMarkDefaultState()
			want := maps.Clone(s.states)
			was, is := want[tt.was], want[tt.id]
			was.Default, was.UpdatedAt = false, now
			want[tt.was] = was
			is.Default, is.UpdatedAt = true, now
			want[tt.id] = is
			err := uc.Execute(as(bob), tt.id)
			if err != nil || !maps.Equal(s.states, want) {
				t.Errorf("Execute() = %v, the states after it %v; want nil, %v", err, s.states, want)
			}
			sharedtest.WantWrites(t, f.log.calls, defaultMarked(bob, tt.id, tt.project)...)
		})
	}
}

// Refusals, each in its place: no caller, before the transaction; a state
// that is not there, a workspace or project deleted while its lock waited,
// a state deleted or moved to ops meanwhile, and a caller who does not see
// web, each project.state_not_found; a member, the Authorizer's 403. Then a
// state the second statement passed over, project.state_not_found, which
// the transaction rolls the first back from. A refusal before the
// statements leaves the states as they were.
func TestMarkDefaultStateRefuses(t *testing.T) {
	for _, tt := range []struct {
		name  string
		ctx   context.Context
		id    uuid.UUID
		set   func(f *writeFixture, s *fakeStates)
		want  error
		steps []string // how far it got (outcome)
	}{
		{"no caller", context.Background(), webTodo, nil, shared.Unauthenticated(), nil},
		{"no state", as(bob), uuid.Nil(), nil, domain.ErrStateNotFound, underTheLock},
		{"acme deleted while its lock waited", as(bob), webTodo, func(f *writeFixture, _ *fakeStates) { f.workspaces.gone = true },
			domain.ErrStateNotFound, underTheLock},
		{"web deleted while its lock waited", as(bob), webTodo, func(f *writeFixture, _ *fakeStates) { f.store.deleted = true },
			domain.ErrStateNotFound, underTheLock},
		{"the state deleted while the locks waited", as(bob), webTodo, func(f *writeFixture, _ *fakeStates) { f.store.reread.gone = true },
			domain.ErrStateNotFound, underTheLock},
		{"the state moved to ops", as(bob), webTodo, func(f *writeFixture, _ *fakeStates) { f.store.reread.project = opsID },
			domain.ErrStateNotFound, underTheLock},
		{"a caller who does not see web", as(erin), webTodo, nil, domain.ErrStateNotFound, underTheLock},
		{"a member", as(alice), webTodo, nil, shared.Forbidden(), underTheLock},
		{"a state the second statement passed over", as(bob), webTodo, func(_ *writeFixture, s *fakeStates) { s.passOver = "gone" },
			domain.ErrStateNotFound, defaultMarked(bob, webTodo, webID)},
	} {
		t.Run(tt.name, func(t *testing.T) {
			uc, f, s := newMarkDefaultState()
			if tt.set != nil {
				tt.set(f, s)
			}
			before := maps.Clone(s.states)
			err := uc.Execute(tt.ctx, tt.id)
			outcome{tt.name, tt.want, tt.steps}.check(t, err, f)
			ran := slices.ContainsFunc(f.log.calls, func(call string) bool { return strings.HasPrefix(call, "MarkDefaultState ") })
			if !ran && !maps.Equal(s.states, before) {
				t.Errorf("the states after the refusal: %v; want them as they were, %v", s.states, before)
			}
		})
	}
}

// Every port's failure comes back as itself, the commit's too, after the
// calls before it and none after.
func TestMarkDefaultStateReturnsEachFailure(t *testing.T) {
	all := defaultMarked(bob, webTodo, webID)
	fail := func(method string) func(f *writeFixture) {
		return func(f *writeFixture) { f.store.errs = map[string]error{method: errDisk} }
	}
	for _, tt := range []struct {
		name string
		fail func(f *writeFixture)
		at   string // where it stopped, as lockPath.Stopped has it
	}{
		{"the state's read", fail("StateByID"), sharedtest.UnderTheLock},
		{"the workspace's lock", func(f *writeFixture) { f.workspaces.err = errDisk }, sharedtest.UnderTheLock},
		{"the project's lock", fail("LockProject"), sharedtest.UnderTheLock},
		{"the read under the locks", func(f *writeFixture) { f.store.reread.err = errDisk }, sharedtest.UnderTheLock},
		{"the decision", func(f *writeFixture) { f.auth.errs[grantKey{bob, acme.ID}] = errDisk }, sharedtest.UnderTheLock},
		{"the statements", fail("MarkDefaultState"), "MarkDefaultState"},
		{"the commit", func(f *writeFixture) { f.tx.commitErr = errDisk }, "MarkDefaultState"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			uc, f, _ := newMarkDefaultState()
			tt.fail(f)
			err := uc.Execute(as(bob), webTodo)
			outcome{tt.name, errDisk, lockPath.Stopped(all, tt.at)}.check(t, err, f)
		})
	}
}
