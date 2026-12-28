package app_test

import (
	"context"
	"errors"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// newLeave is LeaveWorkspace over membersFixture's fakes: in acme alice is
// the admin, bob a member, carol's membership has ended; in beta bob is a
// guest.
func newLeave() (*app.LeaveWorkspace, *membersFixture, *sharedtest.Tx) {
	f := newMembers()
	tx := &sharedtest.Tx{Log: &f.log.calls}
	return app.NewLeaveWorkspace(app.LeaveWorkspaceDeps{Workspaces: f.workspaces, Profiles: f.profiles, Projects: f.projects, Auth: f.auth, Tx: tx, Clock: sharedtest.Clock{At: clockNow}}), f, tx
}

// otherAdmin is the call that asks whether w has an active admin other than
// user.
func otherAdmin(user app.AccountState, w domain.Workspace) string {
	return "HasOtherAdmin " + w.ID.String() + " " + user.ID.String()
}

// The caller leaves: the workspace locked FOR NO KEY UPDATE by its slug, the
// decision, then the ending of his own membership, by himself at the
// clock's one time, all in one transaction (M3 design 3.6, 3.8). A member
// and a guest are asked nothing more; an admin leaves when the workspace
// has another active admin: dave, made acme's admin for the case.
func TestLeaveWorkspaceLocksDecidesThenEnds(t *testing.T) {
	dave := app.AccountState{ID: uuid.NewV7(), Email: "dave@corp.com", Active: true}
	tests := []struct {
		name string
		user app.AccountState
		w    domain.Workspace
		set  func(f *membersFixture)
		want []string // its steps after the decision
	}{
		{"a member", bob, acme, nil, endingCalls(acme.ID, bob, bob.ID)},
		{"a guest", bob, beta, nil, endingCalls(beta.ID, bob, bob.ID)},
		{"an admin, beside another", alice, acme, func(f *membersFixture) {
			f.workspaces.memberships[acme.ID] = append(f.workspaces.memberships[acme.ID],
				domain.Membership{ID: uuid.NewV7(), WorkspaceID: acme.ID, MemberID: dave.ID, Role: shared.RoleAdmin, IsActive: true})
		}, append([]string{otherAdmin(alice, acme)}, endingCalls(acme.ID, alice, alice.ID)...)},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			uc, f, tx := newLeave()
			if tt.set != nil {
				tt.set(f)
			}
			err := uc.Execute(as(tt.user), tt.w.Slug)
			if err != nil || tx.Calls != 1 {
				t.Errorf("Execute() = %v in %d transactions; want nil in one", err, tx.Calls)
			}
			sharedtest.WantWrites(t, f.log.calls, append(lockedDecision(tt.user, tt.w, "LockWorkspaceBySlug", domain.ActionLeave), tt.want...)...)
		})
	}
}

// Each refusal is the answer, and nothing is ended. A workspace not there,
// deleted while the lock waited, or of which the caller is not an active
// member is workspace.not_found; acme's only active admin is
// workspace.sole_admin, beside a member or alone (M3 design 3.7 rule 1),
// asked after the decision; a failure is never a 404, nor any other
// problem. Each comes out of the transaction as itself. The clock logs its
// reads among the calls: no refusal reads it.
func TestLeaveWorkspaceRefusals(t *testing.T) {
	failure := errors.New("connection reset")
	tests := []struct {
		name  string
		user  app.AccountState
		slug  string
		set   func(f *membersFixture)
		want  error
		steps []string // how far it got, as lockPath.WantGotTo has it
	}{
		{"no such workspace", bob, "gone", nil, domain.ErrNotFound, underTheLock},
		{"deleted while the lock waited", bob, "acme", func(f *membersFixture) { f.workspaces.lockErrs = map[string]error{"acme": app.ErrNotFound} },
			domain.ErrNotFound, underTheLock},
		{"not a member", carol, "acme", nil, domain.ErrNotFound, underTheLock},
		{"the only admin", alice, "acme", nil, domain.ErrSoleAdmin, []string{"Authorize", otherAdmin(alice, acme)}},
		{"the only admin, alone", alice, "acme",
			func(f *membersFixture) { f.workspaces.memberships[acme.ID] = []domain.Membership{aliceInAcme} }, domain.ErrSoleAdmin,
			[]string{"Authorize", otherAdmin(alice, acme)}},
		{"the lock failed", bob, "acme", func(f *membersFixture) { f.workspaces.lockErrs = map[string]error{"acme": failure} }, failure,
			underTheLock},
		{"the Authorizer failed", bob, "acme", func(f *membersFixture) { f.auth.Fail(bob.ID, acme.ID, failure) }, failure,
			underTheLock},
		{"the question of another admin failed", alice, "acme",
			func(f *membersFixture) { f.workspaces.endErrs = map[string]error{"HasOtherAdmin": failure} }, failure,
			[]string{"Authorize", otherAdmin(alice, acme)}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			f := newMembers()
			tx := &sharedtest.Tx{Log: &f.log.calls}
			uc := app.NewLeaveWorkspace(app.LeaveWorkspaceDeps{Workspaces: f.workspaces, Profiles: f.profiles, Projects: f.projects, Auth: f.auth, Tx: tx, Clock: f.log.clock()})
			if tt.set != nil {
				tt.set(f)
			}
			err := uc.Execute(as(tt.user), tt.slug)
			if !errors.Is(err, tt.want) || !tx.Answered(err) {
				t.Errorf("Execute() = %v, the transaction's function returned %v; want %v from it", err, tx.Returned, tt.want)
			}
			answeredAs(t, tt.name, err, tt.want)
			if tx.Calls != 1 {
				t.Errorf("%d transactions, want one", tx.Calls)
			}
			lockPath.WantGotTo(t, f.log.calls, tt.steps...)
		})
	}
	uc, f, tx := newLeave()
	if err := uc.Execute(context.Background(), "acme"); !errors.Is(err, shared.Unauthenticated()) || len(f.log.calls) != 0 || tx.Calls != 0 {
		t.Errorf("Execute() without an actor = %v, calls %q in %d transactions; want 401 unauthorized and no call", err, f.log.calls, tx.Calls)
	}
}

// Each failure of the leaving's ending, or of its commit, the projects'
// refusal of the only active admin of a project with other active members
// among them (M3 design 3.7 rule 2), fails the transaction, which the
// database then rolls back, the steps before with it (endingFailures,
// endingFailure.check).
func TestLeaveWorkspaceFailsWithinTheTransaction(t *testing.T) {
	for _, tt := range endingFailures() {
		t.Run(tt.name, func(t *testing.T) {
			uc, f, tx := newLeave()
			tt.set(f, tx)
			tt.check(t, uc.Execute(as(bob), "acme"), f, tx, append(lockedDecision(bob, acme, "LockWorkspaceBySlug", domain.ActionLeave),
				endingCalls(acme.ID, bob, bob.ID)...))
		})
	}
}
