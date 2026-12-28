package app_test

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// newUpdateMember is UpdateWorkspaceMember over membersFixture's fakes: in
// acme alice is the admin, bob a member, carol's membership has ended.
func newUpdateMember() (*app.UpdateWorkspaceMember, *membersFixture, *sharedtest.Tx) {
	f := newMembers()
	tx := &sharedtest.Tx{Log: &f.log.calls}
	return updateWorkspaceMember(f.workspaces, f.projects, f.profiles, f.auth, tx, sharedtest.Clock{At: clockNow}, f.log), f, tx
}

// UpdateWorkspaceMember reads the membership, locks its workspace FOR NO
// KEY UPDATE, reads it again, decides, then writes the role and reads the
// member's profile, all in one transaction (M3 design 3.6); a change to
// guest makes him a guest in acme's projects in between, by alice at the
// role's time (M3 design 3.3), a change to another role leaves them. The
// admin sees the address.
func TestUpdateWorkspaceMemberLocksThenDecidesThenWrites(t *testing.T) {
	at := clockNow.Format(time.RFC3339Nano)
	for _, tt := range []struct {
		role    shared.Role
		cascade []string
	}{
		{shared.RoleGuest, []string{fmt.Sprintf("DemoteToGuest %s %s by %s at %s", acme.ID, bob.ID, alice.ID, at)}},
		{shared.RoleMember, nil},
		{shared.RoleAdmin, nil},
	} {
		t.Run(fmt.Sprintf("to %d", tt.role), func(t *testing.T) {
			uc, f, tx := newUpdateMember()
			got, err := uc.Execute(as(alice), bobInAcme.ID, tt.role)
			want := bobInAcme
			want.Role = tt.role
			if err != nil || !sameMembers([]domain.Member{got}, []domain.Member{withUser(want, true)}) {
				t.Errorf("Execute() = %+v, %v; want %+v", got, err, withUser(want, true))
			}
			wantCalls := slices.Concat(afterHisCredential(alice, lockedMember(alice, bobInAcme, domain.ActionMemberUpdate)),
				[]string{fmt.Sprintf("UpdateMemberRole %s to %d by %s at %s", bobInAcme.ID, tt.role, alice.ID, at)}, tt.cascade,
				[]string{fmt.Sprintf("PublicProfiles %v", []uuid.UUID{bob.ID})})
			if tx.Calls != 1 {
				t.Errorf("%d transactions, want one", tx.Calls)
			}
			sharedtest.WantWrites(t, f.log.calls, wantCalls...)
		})
	}
}

// The answer's address follows the caller's grant, not the member's role:
// a grant that does not see addresses (a guest's, which the rule never
// gives today) gets none.
func TestUpdateWorkspaceMemberShowsTheAddressByTheCallersRole(t *testing.T) {
	for role, seen := range map[shared.Role]bool{shared.RoleAdmin: true, shared.RoleMember: true, shared.RoleGuest: false} {
		t.Run(fmt.Sprintf("granted as %d", role), func(t *testing.T) {
			uc, f, _ := newUpdateMember()
			f.auth.Grants[sharedtest.Who{alice.ID, acme.ID}] = shared.Grant{WorkspaceRole: role}
			got, err := uc.Execute(as(alice), bobInAcme.ID, shared.RoleGuest)
			want := bobInAcme
			want.Role = shared.RoleGuest
			if err != nil || !sameMembers([]domain.Member{got}, []domain.Member{withUser(want, seen)}) {
				t.Errorf("Execute() = %+v, %v; want %+v", got, err, withUser(want, seen))
			}
		})
	}
}

// Each refusal and failure is the answer, and no role is written. The
// role's check comes first. A membership that is not there or deleted
// meanwhile, of a workspace not there, deleted meanwhile or not visible is
// workspace.member_not_found, and so, before any decision, is one of
// another workspace when read again under the lock (M3 design 3.6
// convention 2), though the caller is that one's admin too; a member's
// forbidden comes before any check of the target, so he learns nothing
// about it; then an ended membership is workspace.member_not_found, also
// when it is the caller's own, and the caller's own active one
// workspace.own_membership; a failure is never a 404.
func TestUpdateWorkspaceMemberRefusals(t *testing.T) {
	failure := errors.New("connection reset")
	forbidBob := func(f *membersFixture) { f.auth.Fail(bob.ID, acme.ID, shared.Forbidden()) }
	stranger := domain.Membership{ID: uuid.NewV7(), WorkspaceID: uuid.NewV7(), MemberID: bob.ID, Role: shared.RoleMember, IsActive: true}
	tests := []struct {
		name string
		user app.AccountState
		id   uuid.UUID
		role shared.Role
		set  func(f *membersFixture)
		want error
	}{
		{"no such membership", alice, stranger.ID, shared.RoleGuest, nil, domain.ErrMemberNotFound},
		{"no such workspace", alice, stranger.ID, shared.RoleGuest,
			func(f *membersFixture) {
				f.workspaces.memberships[stranger.WorkspaceID] = []domain.Membership{stranger}
			},
			domain.ErrMemberNotFound},
		{"acme deleted while the lock waited", alice, bobInAcme.ID, shared.RoleGuest,
			func(f *membersFixture) { f.workspaces.lockErrs = map[string]error{"acme": app.ErrNotFound} }, domain.ErrMemberNotFound},
		{"deleted while the lock waited", alice, bobInAcme.ID, shared.RoleGuest,
			func(f *membersFixture) {
				f.workspaces.onLock = func() { f.workspaces.memberships[acme.ID] = []domain.Membership{aliceInAcme, carolInAcme} }
			},
			domain.ErrMemberNotFound},
		{"of beta when read again under the lock", alice, bobInAcme.ID, shared.RoleGuest,
			func(f *membersFixture) {
				f.auth.Grants[sharedtest.Who{alice.ID, beta.ID}] = shared.Grant{WorkspaceRole: shared.RoleAdmin}
				f.workspaces.onLock = func() { f.workspaces.memberships[acme.ID][1].WorkspaceID = beta.ID }
			},
			domain.ErrMemberNotFound},
		{"not visible", carol, bobInAcme.ID, shared.RoleGuest, nil, domain.ErrMemberNotFound},
		{"a member", bob, aliceInAcme.ID, shared.RoleGuest, forbidBob, shared.Forbidden()},
		{"a member, of an ended membership", bob, carolInAcme.ID, shared.RoleGuest, forbidBob, shared.Forbidden()},
		{"a member, of his own", bob, bobInAcme.ID, shared.RoleGuest, forbidBob, shared.Forbidden()},
		{"an ended membership", alice, carolInAcme.ID, shared.RoleMember, nil, domain.ErrMemberNotFound},
		{"ended while the lock waited", alice, bobInAcme.ID, shared.RoleGuest,
			func(f *membersFixture) {
				f.workspaces.onLock = func() { f.workspaces.memberships[acme.ID][1].IsActive = false }
			},
			domain.ErrMemberNotFound},
		{"his own", alice, aliceInAcme.ID, shared.RoleMember, nil, domain.ErrOwnMembership},
		{"his own, ended", alice, aliceInAcme.ID, shared.RoleMember,
			func(f *membersFixture) { f.workspaces.memberships[acme.ID][0].IsActive = false }, domain.ErrMemberNotFound},
		{"the read failed", alice, bobInAcme.ID, shared.RoleGuest, func(f *membersFixture) { f.workspaces.membersErr = failure }, failure},
		{"the lock failed", alice, bobInAcme.ID, shared.RoleGuest, func(f *membersFixture) { f.workspaces.lockErrs = map[string]error{"acme": failure} },
			failure},
		{"the read under the lock failed", alice, bobInAcme.ID, shared.RoleGuest,
			func(f *membersFixture) { f.workspaces.onLock = func() { f.workspaces.membersErr = failure } }, failure},
		{"the Authorizer failed", alice, bobInAcme.ID, shared.RoleGuest,
			func(f *membersFixture) { f.auth.Fail(alice.ID, acme.ID, failure) }, failure},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			uc, f, tx := newUpdateMember()
			if tt.set != nil {
				tt.set(f)
			}
			got, err := uc.Execute(as(tt.user), tt.id, tt.role)
			if !errors.Is(err, tt.want) || got != (domain.Member{}) {
				t.Errorf("Execute() = %+v, %v; want no member and %v", got, err, tt.want)
			}
			answeredAs(t, err, tt.want)
			if tx.Calls != 1 {
				t.Errorf("%d transactions, want one", tx.Calls)
			}
			lockPath.WantGotTo(t, f.log.calls, underHisLock...)
		})
	}
	uc, f, _ := newUpdateMember()
	want := shared.Invalid(shared.FieldError{Field: "role", Code: shared.FieldInvalidFormat, Message: "is not 5, 15 or 20"})
	if got, err := uc.Execute(as(alice), bobInAcme.ID, 10); !errors.Is(err, want) || got != (domain.Member{}) || len(f.log.calls) != 0 {
		t.Errorf("to a role outside the three: Execute() = %+v, %v, calls %q; want %v before anything", got, err, f.log.calls, want)
	}
}

// A failed write, a failed step of the projects, a failed read of the
// profile, and a member without an account each fail the transaction, which
// the database then rolls back, the role's change with it:
// the answer is the error, never a member and never a problem of the
// contract (so a 500); a failure is the one injected. The calls are the
// change's own, each once and in the transaction, up to the failing one:
// nothing runs after it, and it is not tried again.
func TestUpdateWorkspaceMemberFailsWithinTheTransaction(t *testing.T) {
	failure := errors.New("connection reset")
	at := clockNow.Format(time.RFC3339Nano)
	all := slices.Concat(afterHisCredential(alice, lockedMember(alice, bobInAcme, domain.ActionMemberUpdate)), []string{
		fmt.Sprintf("UpdateMemberRole %s to %d by %s at %s", bobInAcme.ID, shared.RoleGuest, alice.ID, at),
		fmt.Sprintf("DemoteToGuest %s %s by %s at %s", acme.ID, bob.ID, alice.ID, at),
		fmt.Sprintf("PublicProfiles %v", []uuid.UUID{bob.ID}),
	})
	tests := []struct {
		name string
		set  func(f *membersFixture)
		want error  // the injected failure; nil for the use case's own error
		at   string // the failing call, the last one
	}{
		{"the write", func(f *membersFixture) { f.workspaces.roleErr = failure }, failure, "UpdateMemberRole"},
		{"the projects' step", func(f *membersFixture) { f.projects.errs = map[string]error{"DemoteToGuest": failure} }, failure, "DemoteToGuest"},
		{"the profile", func(f *membersFixture) { f.profiles.err = failure }, failure, "PublicProfiles"},
		{"a member without one", func(f *membersFixture) { f.profiles.profiles = profiles[:2] }, nil, "PublicProfiles"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			uc, f, tx := newUpdateMember()
			tt.set(f)
			got, err := uc.Execute(as(alice), bobInAcme.ID, shared.RoleGuest)
			var se *shared.Error
			if err == nil || errors.As(err, &se) || got != (domain.Member{}) || tx.Calls != 1 {
				t.Errorf("Execute() = %+v, %v in %d transactions; want an error that is no *shared.Error, in one", got, err, tx.Calls)
			}
			if tt.want != nil && !errors.Is(err, tt.want) {
				t.Errorf("Execute() = %v, want %v", err, tt.want)
			}
			lockPath.WantGotTo(t, f.log.calls, lockPath.Stopped(all, tt.at)...)
		})
	}
	uc, f, _ := newUpdateMember()
	if _, err := uc.Execute(context.Background(), bobInAcme.ID, shared.RoleGuest); !errors.Is(err, shared.Unauthenticated()) || len(f.log.calls) != 0 {
		t.Errorf("Execute() without an actor = %v, calls %q; want 401 unauthorized and no call", err, f.log.calls)
	}
}
