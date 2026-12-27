package app_test

import (
	"fmt"
	"log/slog"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// Each write reads its business audit clock once, in its
// transaction, after its lock and its decision, just before it writes
// (P2 spec 2.6): a write
// that queued behind another on the lock never stamps an earlier time than
// the one it waited for. The deletion reads it after the locks of its
// invitations and its projects too (M4 design 3.5), and its cascade uses
// that one read for every step, a change to guest or a restoring as a
// guest for the projects' step, and a removal and a leaving for each step
// of the ending.
// reactivate-member, which checks no permission, reads it after the
// workspace's lock and the membership's read; the deactivation's
// memberships, after every workspace's lock, the check of the only admin
// and the lock of the invitations it deletes.
// Image-bearing writes additionally read the credential expiry clock before
// CallerLock; their audit time still comes after all image locks.
// The clock logs its read among the fakes' calls.
func TestEachWriteReadsTheClockUnderItsLock(t *testing.T) {
	at := clockNow.Format(time.RFC3339Nano)
	erinToAcme := invitationTo(erin, acme, shared.RoleGuest)
	tests := []struct {
		name string
		run  func() (calls []string, err error)
		want []string
	}{
		{"updateWorkspace", func() ([]string, error) {
			_, f := newUpdate()
			_, err := updateWorkspace(f.workspaces, f.auth, f.tx, clockAt{clockNow, f.log}).
				Execute(as(alice), "acme", domain.WorkspacePatch{Name: ptr("Renamed")})
			return f.log.calls, err
		}, append(afterHisClock(alice, lockedDecision(alice, acme, "LockWorkspaceBySlug", domain.ActionUpdate)), "WorkspaceBySlug acme", "Now",
			"UpdateWorkspace "+acme.ID.String()+` name="Renamed" size=<nil> timezone=<nil> by `+alice.ID.String()+" at "+at)},
		{"updateWorkspacePreferences", func() ([]string, error) {
			f := newPrefs()
			_, err := app.NewUpdateWorkspacePreferences(f.workspaces, f.auth, f.tx, clockAt{clockNow, f.log}).
				Execute(as(bob), "beta", domain.PreferencesPatch{})
			return f.log.calls, err
		}, append(lockedDecision(bob, beta, "ShareWorkspaceBySlug", domain.ActionPreferencesUpdate), "Now",
			"UpsertPreferences "+beta.ID.String()+" "+bob.ID.String()+" mode=<nil> limit=<nil> at "+at)},
		{"deleteWorkspace", func() ([]string, error) {
			_, f := newDelete()
			err := app.NewDeleteWorkspace(app.DeleteWorkspaceDeps{Workspaces: f.workspaces, Projects: f.projects, Auth: f.auth, Tx: f.tx, Clock: clockAt{now, f.log}, Events: f, Logger: slog.New(slog.DiscardHandler)}).
				Execute(as(alice), "acme")
			return f.log.calls, err
		}, slices.Concat(lockedDecision(alice, acme, "LockWorkspaceBySlug", domain.ActionDelete), deletionLocks(acme), []string{"Now"},
			cascadeCalls(alice, acme))},
		{"updateWorkspaceMember", func() ([]string, error) {
			f := newMembers()
			_, err := updateWorkspaceMember(f.workspaces, f.projects, f.profiles, f.auth, &fakeTx{log: f.log}, clockAt{clockNow, f.log}, f.log).
				Execute(as(alice), bobInAcme.ID, shared.RoleGuest)
			return f.log.calls, err
		}, append(afterHisClock(alice, lockedMember(alice, bobInAcme, domain.ActionMemberUpdate)), "Now",
			fmt.Sprintf("UpdateMemberRole %s to %d by %s at %s", bobInAcme.ID, shared.RoleGuest, alice.ID, at),
			fmt.Sprintf("DemoteToGuest %s %s by %s at %s", acme.ID, bob.ID, alice.ID, at),
			fmt.Sprintf("PublicProfiles %v", []uuid.UUID{bob.ID}))},
		{"removeWorkspaceMember", func() ([]string, error) {
			f := newMembers()
			err := app.NewRemoveWorkspaceMember(app.RemoveMemberDeps{Members: f.workspaces, Profiles: f.profiles, Projects: f.projects, Auth: f.auth, Tx: &fakeTx{log: f.log}, Clock: clockAt{clockNow, f.log}}).
				Execute(as(alice), bobInAcme.ID)
			return f.log.calls, err
		}, slices.Concat(lockedMember(alice, bobInAcme, domain.ActionMemberRemove), []string{"Now"}, endingCalls(acme.ID, bob, alice.ID))},
		{"leaveWorkspace", func() ([]string, error) {
			f := newMembers()
			err := app.NewLeaveWorkspace(app.LeaveWorkspaceDeps{Workspaces: f.workspaces, Profiles: f.profiles, Projects: f.projects, Auth: f.auth, Tx: &fakeTx{log: f.log}, Clock: clockAt{clockNow, f.log}}).Execute(as(bob), "acme")
			return f.log.calls, err
		}, slices.Concat(lockedDecision(bob, acme, "LockWorkspaceBySlug", domain.ActionLeave), []string{"Now"}, endingCalls(acme.ID, bob, bob.ID))},
		{"reactivate-member", func() ([]string, error) {
			uc, f := newReactivate()
			_, err := uc.Execute(t.Context(), "acme", carol.Email)
			return f.log.calls, err
		}, append(reactivationCalls(carol, acme), "Now", "ReactivateMember "+acme.ID.String()+" "+carol.ID.String()+" at "+at,
			"CountInactive "+acme.ID.String()+" "+carol.ID.String())},
		{"the deactivation's memberships", func() ([]string, error) {
			f := newMembers()
			err := deactivating(f, &fakeTx{log: f.log}, bob)
			return f.log.calls, err
		}, deactivationCalls(bob, acme.ID, beta.ID)},
		{"updateWorkspaceInvitation", func() ([]string, error) {
			f := newInvitations()
			_, err := app.NewUpdateWorkspaceInvitation(app.UpdateInvitationDeps{Invitations: f.invitations, Auth: f.auth, Tx: f.tx, Clock: clockAt{clockNow, f.log}, MAC: f.mac}).
				Execute(as(alice), carolToAcme.ID, shared.RoleGuest)
			return f.log.calls, err
		}, append(lockedInvitation(alice, carolToAcme, domain.ActionInvitationUpdate), "Now",
			fmt.Sprintf("UpdateInvitationRole %s to %d by %s at %s", carolToAcme.ID, shared.RoleGuest, alice.ID, at))},
		{"deleteWorkspaceInvitation", func() ([]string, error) {
			f := newInvitations()
			err := app.NewDeleteWorkspaceInvitation(f.invitations, f.auth, f.tx, clockAt{clockNow, f.log}).Execute(as(alice), daveToAcme.ID)
			return f.log.calls, err
		}, append(lockedInvitation(alice, daveToAcme, domain.ActionInvitationDelete), "Now",
			fmt.Sprintf("DeleteInvitation %s by %s at %s", daveToAcme.ID, alice.ID, at))},
		{"acceptWorkspaceInvitation", func() ([]string, error) {
			f := responding(frankToAcme)
			_, err := app.NewAcceptWorkspaceInvitation(app.AcceptInvitationDeps{Caller: &fakeCallerLock{log: f.log}, Images: noWorkspaceImages{}, Accounts: f.accounts, Invitations: f.invitations,
				Projects: f.projects, Tx: f.tx, Clock: clockAt{clockNow, f.log}, MAC: f.mac}).
				Execute(as(frank), frankToAcme.ID, tokenOf(f.mac, frankToAcme.ID))
			return f.log.calls, err
		}, append(afterHisClock(frank, answering(frank, frankToAcme, "LockWorkspace")), "Now", "MemberOf "+acme.ID.String()+" "+frank.ID.String(),
			fmt.Sprintf("CreateMember %s in %s as %d by %s at %s", frank.ID, acme.ID, shared.RoleMember, frank.ID, at),
			fmt.Sprintf("AcceptInvitation %s by %s at %s", frankToAcme.ID, frank.ID, at), "WorkspaceByID "+acme.ID.String())},
		{"acceptWorkspaceInvitation, restoring a guest", func() ([]string, error) {
			f := responding(erinToAcme)
			_, err := app.NewAcceptWorkspaceInvitation(app.AcceptInvitationDeps{Caller: &fakeCallerLock{log: f.log}, Images: noWorkspaceImages{}, Accounts: f.accounts, Invitations: f.invitations,
				Projects: f.projects, Tx: f.tx, Clock: clockAt{clockNow, f.log}, MAC: f.mac}).
				Execute(as(erin), erinToAcme.ID, tokenOf(f.mac, erinToAcme.ID))
			return f.log.calls, err
		}, append(afterHisClock(erin, answering(erin, erinToAcme, "LockWorkspace")), "Now", "MemberOf "+acme.ID.String()+" "+erin.ID.String(),
			fmt.Sprintf("RestoreMember %s as %d by %s at %s", erinInAcme.ID, shared.RoleGuest, erin.ID, at),
			fmt.Sprintf("DemoteToGuest %s %s by %s at %s", acme.ID, erin.ID, erin.ID, at),
			fmt.Sprintf("AcceptInvitation %s by %s at %s", erinToAcme.ID, erin.ID, at), "WorkspaceByID "+acme.ID.String())},
		{"declineWorkspaceInvitation", func() ([]string, error) {
			f := responding(frankToAcme)
			err := app.NewDeclineWorkspaceInvitation(app.DeclineInvitationDeps{Accounts: f.accounts, Invitations: f.invitations, Tx: f.tx, Clock: clockAt{clockNow, f.log}, MAC: f.mac}).
				Execute(as(frank), frankToAcme.ID, tokenOf(f.mac, frankToAcme.ID))
			return f.log.calls, err
		}, append(answering(frank, frankToAcme, "ShareWorkspace"), "Now",
			fmt.Sprintf("DeclineInvitation %s by %s at %s", frankToAcme.ID, frank.ID, at))},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			calls, err := tt.run()
			if err != nil {
				t.Errorf("Execute() = %v", err)
			}
			sharedtest.WantWrites(t, calls, tt.want...)
		})
	}
}

// afterHisClock is afterHisCredential with the reading of the clock his
// credential is checked at, before it.
func afterHisClock(user app.AccountState, steps []string) []string {
	steps = afterHisCredential(user, steps)
	return slices.Insert(steps, slices.Index(steps, callerImageCall(user)), "Now")
}
