package app_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

func ptr[T any](v T) *T { return &v }

// updateFixture is UpdateWorkspace over fakes sharing one log: alice is
// acme's admin, bob beta's.
type updateFixture struct {
	log        *callLog
	tx         *sharedtest.Tx
	workspaces *fakeWorkspaces
	auth       *sharedtest.Authorizer
}

func newUpdate() (*app.UpdateWorkspace, *updateFixture) {
	log := &callLog{}
	f := &updateFixture{log: log, tx: &sharedtest.Tx{Log: &log.calls}, workspaces: &fakeWorkspaces{log: log, workspaces: []domain.Workspace{acme, beta}},
		auth: &sharedtest.Authorizer{Log: &log.calls, Grants: map[sharedtest.Who]shared.Grant{
			{alice.ID, acme.ID}: {WorkspaceRole: shared.RoleAdmin},
			{bob.ID, beta.ID}:   {WorkspaceRole: shared.RoleAdmin},
		}}}
	return updateWorkspace(f.workspaces, f.auth, f.tx, sharedtest.Clock{At: clockNow}), f
}

// UpdateWorkspace locks the workspace FOR NO KEY UPDATE, then decides, then
// writes, all in one transaction (M3 design 3.6): the patch is applied by
// the caller at the clock's time, and the answer is the row as stored, its
// updated_at the store's, with the caller's role. Two callers, two
// workspaces.
func TestUpdateWorkspaceLocksThenDecidesThenWrites(t *testing.T) {
	size := "11-50"
	tests := []struct {
		name string
		user app.AccountState
		w    domain.Workspace
		p    domain.WorkspacePatch
		call string
	}{
		{"its name, size and time zone", alice, acme, domain.WorkspacePatch{Name: ptr("Acme Inc"), OrganizationSize: &size, Timezone: ptr("Asia/Shanghai")},
			`name="Acme Inc" size="11-50" timezone="Asia/Shanghai"`},
		{"its time zone", bob, beta, domain.WorkspacePatch{Timezone: ptr("Europe/Paris")}, `name=<nil> size=<nil> timezone="Europe/Paris"`},
		{"nothing", alice, acme, domain.WorkspacePatch{}, `name=<nil> size=<nil> timezone=<nil>`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			uc, f := newUpdate()
			got, err := uc.Execute(as(tt.user), tt.w.Slug, tt.p)
			want := tt.w
			if tt.p.Name != nil {
				want.Name = *tt.p.Name
			}
			if tt.p.OrganizationSize != nil {
				want.OrganizationSize = tt.p.OrganizationSize
			}
			if tt.p.Timezone != nil {
				want.Timezone = *tt.p.Timezone
			}
			want.Role, want.UpdatedAt = shared.RoleAdmin, now
			if err != nil || got != want {
				t.Errorf("Execute() = %+v, %v; want %+v", got, err, want)
			}
			if f.tx.Calls != 1 {
				t.Errorf("%d transactions, want one", f.tx.Calls)
			}
			sharedtest.WantWrites(t, f.log.calls, append(afterHisCredential(tt.user, lockedDecision(tt.user, tt.w, "LockWorkspaceBySlug", domain.ActionUpdate)),
				"WorkspaceBySlug "+tt.w.Slug, "UpdateWorkspace "+tt.w.ID.String()+" "+tt.call+" by "+tt.user.ID.String()+" at "+clockNow.Format(time.RFC3339Nano))...)
		})
	}
}

// Each refusal, and each failure, is the answer, with nothing written: the
// values' check first, without a transaction; then a workspace that is not
// there and one the caller cannot see, both workspace.not_found; a member's
// forbidden; a failed lock, decision or write, never turned into a 404.
func TestUpdateWorkspaceRefusals(t *testing.T) {
	failure := errors.New("connection reset")
	invalid := shared.Invalid(shared.FieldError{Field: "name", Code: shared.FieldTooShort, Message: "must not be empty"})
	rename := domain.WorkspacePatch{Name: ptr("Renamed")}
	tests := []struct {
		name  string
		user  app.AccountState
		slug  string
		p     domain.WorkspacePatch
		set   func(f *updateFixture)
		want  error
		steps []string // how far it got, as lockPath.WantGotTo has it
	}{
		{"invalid values", alice, "acme", domain.WorkspacePatch{Name: ptr("")}, nil, invalid, nil},
		{"no such workspace", alice, "nothing", rename, nil, domain.ErrNotFound, underHisLock},
		{"not visible", bob, "acme", rename, nil, domain.ErrNotFound, underHisLock},
		{"forbidden", carol, "acme", rename, func(f *updateFixture) { f.auth.Fail(carol.ID, acme.ID, shared.Forbidden()) },
			shared.Forbidden(), underHisLock},
		{"the lock failed", alice, "acme", rename, func(f *updateFixture) { f.workspaces.lockErrs = map[string]error{"acme": failure} },
			failure, underHisLock},
		{"the Authorizer failed", alice, "acme", rename, func(f *updateFixture) { f.auth.Fail(alice.ID, acme.ID, failure) },
			failure, underHisLock},
		{"the write failed", alice, "acme", rename, func(f *updateFixture) { f.workspaces.updateErr = failure }, failure,
			[]string{"LockCaller", "Authorize", "WorkspaceBySlug acme", "UpdateWorkspace " + acme.ID.String()}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			uc, f := newUpdate()
			if tt.set != nil {
				tt.set(f)
			}
			got, err := uc.Execute(as(tt.user), tt.slug, tt.p)
			if !errors.Is(err, tt.want) || got != (domain.Workspace{}) {
				t.Errorf("Execute() = %+v, %v; want no workspace and %v", got, err, tt.want)
			}
			if tt.want == failure && errors.Is(err, domain.ErrNotFound) {
				t.Errorf("Execute() = %v, which is also workspace.not_found", err)
			}
			lockPath.WantGotTo(t, f.log.calls, tt.steps...)
		})
	}
}

// Without a caller, UpdateWorkspace is 401 and touches nothing, whatever the
// values.
func TestUpdateWorkspaceWithoutACaller(t *testing.T) {
	for _, p := range []domain.WorkspacePatch{{Name: ptr("Renamed")}, {Name: ptr("")}} {
		uc, f := newUpdate()
		if _, err := uc.Execute(context.Background(), "acme", p); !errors.Is(err, shared.Unauthenticated()) || len(f.log.calls) != 0 || f.tx.Calls != 0 {
			t.Errorf("Execute(%+v) without an actor = %v, calls %q in %d transactions; want 401 unauthorized and nothing", p, err, f.log.calls, f.tx.Calls)
		}
	}
}
