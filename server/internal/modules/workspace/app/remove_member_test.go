package app_test

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// newRemoveMember is RemoveWorkspaceMember over membersFixture's fakes: in
// acme alice is the admin, bob a member, carol's membership has ended.
func newRemoveMember() (*app.RemoveWorkspaceMember, *membersFixture, *sharedtest.Tx) {
	f := newMembers()
	tx := &sharedtest.Tx{Log: &f.log.calls}
	return app.NewRemoveWorkspaceMember(app.RemoveMemberDeps{Members: f.workspaces, Profiles: f.profiles, Projects: f.projects, Auth: f.auth, Tx: tx, Clock: sharedtest.Clock{At: clockNow}}), f, tx
}

// endingCalls are the calls of the ending of user's membership of
// workspace by by at the clock's time (membershipEnd): his address read,
// the pending invitation to it deleted, his membership ended, then his
// project memberships, in that order.
func endingCalls(workspace uuid.UUID, user app.AccountState, by uuid.UUID) []string {
	at := clockNow.Format(time.RFC3339Nano)
	return []string{
		fmt.Sprintf("PublicProfiles %v", []uuid.UUID{user.ID}),
		fmt.Sprintf("DeletePendingInvitations %s %s by %s at %s", workspace, user.Email, by, at),
		fmt.Sprintf("EndMember %s %s by %s at %s", workspace, user.ID, by, at),
		fmt.Sprintf("EndMemberships %v %s by %s at %s", []uuid.UUID{workspace}, user.ID, by, at),
	}
}

// endingFailure is a failure of the ending (membershipEnd) or of the commit
// after it: how it is set, the error the use case answers, nil for its own,
// which is no *shared.Error, and the call it is, the last.
type endingFailure struct {
	name string
	set  func(f *membersFixture, tx *sharedtest.Tx)
	want error
	at   string
}

// endingFailures are the failures of a use case that ends with the ending's
// calls (endingCalls): a failed read of the member's address, a member without
// an account or another account's profile answered for his (whose pending
// invitations would go), a failed step of the ending, the projects' refusal of
// the only active admin of a project with other active members, and a refused
// commit.
func endingFailures() []endingFailure {
	failure := errors.New("connection reset")
	return []endingFailure{
		{"the address", func(f *membersFixture, _ *sharedtest.Tx) { f.profiles.err = failure }, failure, "PublicProfiles"},
		{"a member without an account", func(f *membersFixture, _ *sharedtest.Tx) { f.profiles.profiles = profiles[:2] }, nil, "PublicProfiles"},
		{"another account's profile for his", func(f *membersFixture, _ *sharedtest.Tx) { f.profiles.slipped = profiles[:1] }, nil,
			"PublicProfiles"},
		{"the invitations", func(f *membersFixture, _ *sharedtest.Tx) {
			f.workspaces.endErrs = map[string]error{"DeletePendingInvitations": failure}
		},
			failure, "DeletePendingInvitations"},
		{"the membership", func(f *membersFixture, _ *sharedtest.Tx) {
			f.workspaces.endErrs = map[string]error{"EndMember": failure}
		}, failure,
			"EndMember"},
		{"the projects' step", func(f *membersFixture, _ *sharedtest.Tx) {
			f.projects.errs = map[string]error{"EndMemberships": failure}
		}, failure, "EndMemberships"},
		{"the only admin of a project", func(f *membersFixture, _ *sharedtest.Tx) {
			f.projects.errs = map[string]error{"EndMemberships": projectSoleAdmin}
		}, projectSoleAdmin, "EndMemberships"},
		{"the commit", func(_ *membersFixture, tx *sharedtest.Tx) { tx.CommitErr = failure }, failure, "EndMemberships"},
	}
}

// check fails the test unless err, the use case's answer with tt set, is
// the error as it came, the one the transaction rolled back on or the
// commit's (fakeTx.answered), and no other problem: project.sole_admin
// itself, the 409 of the contract (M3 design 3.7 rule 2); a failure, or
// the use case's own error, no *shared.Error, so a 500. The use case, whose
// steps are all when nothing fails, stopped at the failing one, in the one
// transaction: nothing runs after it, and it is not tried again.
func (tt endingFailure) check(t *testing.T, err error, f *membersFixture, tx *sharedtest.Tx, all []string) {
	t.Helper()
	var se *shared.Error
	switch {
	case tt.want == nil && (err == nil || errors.As(err, &se)):
		t.Errorf("%s failing: Execute() = %v; want an error that is no *shared.Error", tt.name, err)
	case tt.want != nil && !errors.Is(err, tt.want):
		t.Errorf("%s failing: Execute() = %v, want %v", tt.name, err, tt.want)
	}
	// The problem the API answers is the first *shared.Error in the
	// chain: the one injected, or none for a failure (a 500).
	if tt.want != nil && errors.As(err, &se) && error(se) != tt.want {
		t.Errorf("%s failing: Execute() = %v, answered as %s; want %v and no other problem", tt.name, err, se.Code, tt.want)
	}
	if !tx.Answered(err) {
		t.Errorf("%s failing: Execute() = %v, the transaction's function returned %v, its commit failing with %v; want the answer to come "+
			"out of the transaction as itself", tt.name, err, tx.Returned, tx.CommitErr)
	}
	if tx.Calls != 1 {
		t.Errorf("%s failing: %d transactions, want one", tt.name, tx.Calls)
	}
	lockPath.WantGotTo(t, f.log.calls, lockPath.Stopped(all, tt.at)...)
}

// RemoveWorkspaceMember reads the membership, locks its workspace FOR NO
// KEY UPDATE, reads it again, decides, then ends it: the pending
// invitation to the member's address, read through MemberProfiles, his
// membership, his memberships of acme's projects, each by alice at the
// clock's one time, all in one transaction (M3 design 3.6, 3.8). bob's
// membership is ended.
func TestRemoveWorkspaceMemberLocksThenDecidesThenEnds(t *testing.T) {
	uc, f, tx := newRemoveMember()

	err := uc.Execute(as(alice), bobInAcme.ID)

	if err != nil || tx.Calls != 1 {
		t.Errorf("Execute() = %v in %d transactions; want nil in one", err, tx.Calls)
	}
	sharedtest.WantWrites(t, f.log.calls, append(lockedMember(alice, bobInAcme, domain.ActionMemberRemove), endingCalls(acme.ID, bob, alice.ID)...)...)
	if m, err := f.workspaces.MemberByID(context.Background(), bobInAcme.ID); err != nil || m.IsActive {
		t.Errorf("bob's membership of acme after the removal: %+v, %v; want it ended", m, err)
	}
}

// Each refusal is the answer, and nothing is ended. A membership that is
// not there or deleted meanwhile, of a workspace not there, deleted
// meanwhile or not visible is workspace.member_not_found, and so, before
// any decision, is one of another workspace when read again under the lock
// (M3 design 3.6 convention 2), though the caller is that one's admin too;
// a member's forbidden comes before any check of the target, so he learns
// nothing about it; then, in updateWorkspaceMember's order, an ended
// membership is workspace.member_not_found, also when it is the caller's
// own, and the caller's own active one workspace.own_membership; a failure
// is never a 404. Each comes out of the transaction as itself. The clock
// logs its reads among the calls: no refusal reads it.
func TestRemoveWorkspaceMemberRefusals(t *testing.T) {
	failure := errors.New("connection reset")
	forbidBob := func(f *membersFixture) { f.auth.Fail(bob.ID, acme.ID, shared.Forbidden()) }
	stranger := domain.Membership{ID: uuid.NewV7(), WorkspaceID: uuid.NewV7(), MemberID: bob.ID, Role: shared.RoleMember, IsActive: true}
	tests := []struct {
		name string
		user app.AccountState
		id   uuid.UUID
		set  func(f *membersFixture)
		want error
	}{
		{"no such membership", alice, stranger.ID, nil, domain.ErrMemberNotFound},
		{"no such workspace", alice, stranger.ID,
			func(f *membersFixture) {
				f.workspaces.memberships[stranger.WorkspaceID] = []domain.Membership{stranger}
			},
			domain.ErrMemberNotFound},
		{"acme deleted while the lock waited", alice, bobInAcme.ID,
			func(f *membersFixture) { f.workspaces.lockErrs = map[string]error{"acme": app.ErrNotFound} }, domain.ErrMemberNotFound},
		{"deleted while the lock waited", alice, bobInAcme.ID,
			func(f *membersFixture) {
				f.workspaces.onLock = func() { f.workspaces.memberships[acme.ID] = []domain.Membership{aliceInAcme, carolInAcme} }
			},
			domain.ErrMemberNotFound},
		{"of beta when read again under the lock", alice, bobInAcme.ID,
			func(f *membersFixture) {
				f.auth.Grants[sharedtest.Who{alice.ID, beta.ID}] = shared.Grant{WorkspaceRole: shared.RoleAdmin}
				f.workspaces.onLock = func() { f.workspaces.memberships[acme.ID][1].WorkspaceID = beta.ID }
			},
			domain.ErrMemberNotFound},
		{"not visible", carol, bobInAcme.ID, nil, domain.ErrMemberNotFound},
		{"a member", bob, aliceInAcme.ID, forbidBob, shared.Forbidden()},
		{"a member, of an ended membership", bob, carolInAcme.ID, forbidBob, shared.Forbidden()},
		{"a member, of his own", bob, bobInAcme.ID, forbidBob, shared.Forbidden()},
		{"an ended membership", alice, carolInAcme.ID, nil, domain.ErrMemberNotFound},
		{"ended while the lock waited", alice, bobInAcme.ID,
			func(f *membersFixture) {
				f.workspaces.onLock = func() { f.workspaces.memberships[acme.ID][1].IsActive = false }
			},
			domain.ErrMemberNotFound},
		{"his own", alice, aliceInAcme.ID, nil, domain.ErrOwnMembership},
		{"his own, ended", alice, aliceInAcme.ID,
			func(f *membersFixture) { f.workspaces.memberships[acme.ID][0].IsActive = false }, domain.ErrMemberNotFound},
		{"the read failed", alice, bobInAcme.ID, func(f *membersFixture) { f.workspaces.membersErr = failure }, failure},
		{"the lock failed", alice, bobInAcme.ID, func(f *membersFixture) { f.workspaces.lockErrs = map[string]error{"acme": failure} },
			failure},
		{"the read under the lock failed", alice, bobInAcme.ID,
			func(f *membersFixture) { f.workspaces.onLock = func() { f.workspaces.membersErr = failure } }, failure},
		{"the Authorizer failed", alice, bobInAcme.ID,
			func(f *membersFixture) { f.auth.Fail(alice.ID, acme.ID, failure) }, failure},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			f := newMembers()
			tx := &sharedtest.Tx{Log: &f.log.calls}
			uc := app.NewRemoveWorkspaceMember(app.RemoveMemberDeps{Members: f.workspaces, Profiles: f.profiles, Projects: f.projects, Auth: f.auth, Tx: tx, Clock: f.log.clock()})
			if tt.set != nil {
				tt.set(f)
			}
			err := uc.Execute(as(tt.user), tt.id)
			if !errors.Is(err, tt.want) || !tx.Answered(err) {
				t.Errorf("Execute() = %v, the transaction's function returned %v; want %v from it", err, tx.Returned, tt.want)
			}
			answeredAs(t, tt.name, err, tt.want)
			if tx.Calls != 1 {
				t.Errorf("%d transactions, want one", tx.Calls)
			}
			lockPath.WantGotTo(t, f.log.calls, underTheLock...)
		})
	}
	uc, f, tx := newRemoveMember()
	if err := uc.Execute(context.Background(), bobInAcme.ID); !errors.Is(err, shared.Unauthenticated()) || len(f.log.calls) != 0 || tx.Calls != 0 {
		t.Errorf("Execute() without an actor = %v, calls %q in %d transactions; want 401 unauthorized and no call", err, f.log.calls, tx.Calls)
	}
}

// Each failure of the removal's ending, or of its commit, fails the
// transaction, which the database then rolls back, the steps before with
// it (endingFailures, endingFailure.check).
func TestRemoveWorkspaceMemberFailsWithinTheTransaction(t *testing.T) {
	for _, tt := range endingFailures() {
		t.Run(tt.name, func(t *testing.T) {
			uc, f, tx := newRemoveMember()
			tt.set(f, tx)
			tt.check(t, uc.Execute(as(alice), bobInAcme.ID), f, tx,
				append(lockedMember(alice, bobInAcme, domain.ActionMemberRemove), endingCalls(acme.ID, bob, alice.ID)...))
		})
	}
}
