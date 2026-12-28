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

	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// invitationsLocked are the ids the fake's LockInvitationsToDelete returns
// to the Deactivator in these tests, in that order: drawn here, no other
// step could make them up, so a DeleteInvitations given them was given the
// lock's answer.
var invitationsLocked = []uuid.UUID{uuid.NewV7(), uuid.NewV7()}

// deactivating runs the Deactivator over f's fakes, with the clock logging
// its reads among the calls, in tx, as identity's deactivation does: it is
// the last step of that transaction (M3 design 3.9). user is the account
// deactivated, at his address; the invitations' lock finds
// invitationsLocked.
func deactivating(f *membersFixture, tx *sharedtest.Tx, user app.AccountState) error {
	f.workspaces.invitations = invitationsLocked
	d := app.NewDeactivator(f.workspaces, f.projects, f.log.clock())
	return tx.WithinTx(context.Background(), func(ctx context.Context) error { return d.DeactivateMemberships(ctx, user.ID, user.Email) })
}

// deactivationCalls are the calls of the ending of user's memberships of
// workspaces, in id order: those workspaces locked, the only admin asked,
// the invitations it deletes locked, the clock read, those invitations
// deleted by the ids the lock returned (invitationsLocked), his
// memberships of the workspaces ended, then the project cascade's step,
// called once across them; each write by him at the clock's one time.
func deactivationCalls(user app.AccountState, workspaces ...uuid.UUID) []string {
	at := clockNow.Format(time.RFC3339Nano)
	return []string{
		"Begin",
		"LockMemberWorkspaces " + user.ID.String(),
		fmt.Sprintf("SoleAdmin %v %s", workspaces, user.ID),
		fmt.Sprintf("LockInvitationsToDelete %v %s %s", workspaces, user.ID, user.Email),
		"Now",
		fmt.Sprintf("DeleteInvitations %v by %s at %s", invitationsLocked, user.ID, at),
		fmt.Sprintf("EndWorkspaceMemberships %v %s by %s at %s", workspaces, user.ID, user.ID, at),
		fmt.Sprintf("EndMemberships %v %s by %s at %s", workspaces, user.ID, user.ID, at),
	}
}

// The Deactivator ends bob's memberships of acme, a member's, and of beta,
// a guest's, the two workspaces whose active member he is, in their id
// order; the invitations its lock found and his project memberships with
// them, by him at the clock's one time, read after the workspaces' locks,
// the check of the only admin and the invitations' lock (M3 design 3.3,
// 3.6 convention 6, 3.9), all in the transaction it runs in. carol, whose
// membership of acme ended, has none: her workspaces are none, and the
// calls come all the same, over none, so that the invitations to her
// address go too.
func TestDeactivateMembershipsEndsEveryMembership(t *testing.T) {
	for _, tt := range []struct {
		user       app.AccountState
		workspaces []uuid.UUID
	}{{bob, []uuid.UUID{acme.ID, beta.ID}}, {carol, nil}} {
		t.Run(tt.user.Email, func(t *testing.T) {
			f := newMembers()
			tx := &sharedtest.Tx{Log: &f.log.calls}

			err := deactivating(f, tx, tt.user)

			if want := deactivationCalls(tt.user, tt.workspaces...); err != nil || !slices.Equal(f.log.calls, want) {
				t.Errorf("DeactivateMemberships() = %v, calls\n%q\nwant nil,\n%q", err, f.log.calls, want)
			}
			for _, w := range tt.workspaces {
				if m, found, err := f.workspaces.MemberOf(context.Background(), w, tt.user.ID); err != nil || !found || m.IsActive {
					t.Errorf("the membership of %s after the deactivation: %+v, %v, %v; want it ended", w, m, found, err)
				}
			}
		})
	}
}

// The only active admin of a workspace that has another active member
// is refused: alice, acme's, with bob its member, gets
// workspace.sole_admin itself, the 409 of the contract (M3 design 3.7 rule
// 2), before the invitations' lock, before the clock is read and before
// any write; her membership stays.
func TestDeactivateMembershipsRefusesTheOnlyAdmin(t *testing.T) {
	f := newMembers()
	tx := &sharedtest.Tx{Log: &f.log.calls}

	err := deactivating(f, tx, alice)

	if !errors.Is(err, domain.ErrSoleAdmin) {
		t.Errorf("DeactivateMemberships() = %v; want %v", err, domain.ErrSoleAdmin)
	}
	answeredAs(t, err, domain.ErrSoleAdmin)
	if want := sharedtest.Through(deactivationCalls(alice, acme.ID), "SoleAdmin"); !slices.Equal(f.log.calls, want) {
		t.Errorf("calls\n%q\nwant\n%q", f.log.calls, want)
	}
	if m, _, _ := f.workspaces.MemberOf(context.Background(), acme.ID, alice.ID); !m.IsActive {
		t.Error("alice's membership of acme after the refusal: ended; want it active")
	}
}

// Each failure of a step, and the project cascade's refusal, is the
// answer as it came, the first *shared.Error in its chain the one
// injected or none (a 500); no step runs after it, none is tried again.
func TestDeactivateMembershipsFailsAtEachStep(t *testing.T) {
	failure := errors.New("connection reset")
	calls := deactivationCalls(bob, acme.ID, beta.ID)
	for _, tt := range []struct {
		name string
		set  func(f *membersFixture)
		want error
		at   string // the call that fails, the last
	}{
		{"the lock", func(f *membersFixture) { f.workspaces.endErrs = map[string]error{"LockMemberWorkspaces": failure} }, failure, "LockMemberWorkspaces"},
		{"the check", func(f *membersFixture) { f.workspaces.endErrs = map[string]error{"SoleAdmin": failure} }, failure, "SoleAdmin"},
		{"the invitations' lock", func(f *membersFixture) { f.workspaces.endErrs = map[string]error{"LockInvitationsToDelete": failure} },
			failure, "LockInvitationsToDelete"},
		{"the invitations", func(f *membersFixture) { f.workspaces.endErrs = map[string]error{"DeleteInvitations": failure} }, failure, "DeleteInvitations"},
		{"the memberships", func(f *membersFixture) { f.workspaces.endErrs = map[string]error{"EndWorkspaceMemberships": failure} }, failure, "EndWorkspaceMemberships"},
		{"the projects' step", func(f *membersFixture) { f.projects.errs = map[string]error{"EndMemberships": failure} }, failure, "EndMemberships"},
		{"the only admin of a project", func(f *membersFixture) { f.projects.errs = map[string]error{"EndMemberships": projectSoleAdmin} },
			projectSoleAdmin, "EndMemberships"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := newMembers()
			tx := &sharedtest.Tx{Log: &f.log.calls}
			tt.set(f)

			err := deactivating(f, tx, bob)

			if !errors.Is(err, tt.want) {
				t.Errorf("DeactivateMemberships() = %v; want %v", err, tt.want)
			}
			answeredAs(t, err, tt.want)
			if want := sharedtest.Through(calls, tt.at); !slices.Equal(f.log.calls, want) {
				t.Errorf("calls\n%q\nwant\n%q", f.log.calls, want)
			}
		})
	}
}
