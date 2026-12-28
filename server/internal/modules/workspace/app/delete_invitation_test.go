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

func (f *invitationsFixture) delete() *app.DeleteWorkspaceInvitation {
	return app.NewDeleteWorkspaceInvitation(f.invitations, f.auth, f.tx, clockAt{at: clockNow})
}

// DeleteWorkspaceInvitation reads the invitation, locks its workspace FOR
// SHARE, locks the invitation, decides, then deletes it, all in one
// transaction (M3 design 3.6). A declined invitation is deleted as a
// pending one is (3.8). Two admins, two workspaces; the other invitations
// stay.
func TestDeleteWorkspaceInvitationLocksThenDecidesThenDeletes(t *testing.T) {
	for _, tt := range []struct {
		user app.AccountState
		inv  domain.Invitation
		left []domain.Invitation
	}{
		{alice, carolToAcme, []domain.Invitation{daveToAcme, erinToBeta}},
		{alice, daveToAcme, []domain.Invitation{carolToAcme, erinToBeta}},
		{bob, erinToBeta, []domain.Invitation{carolToAcme, daveToAcme}},
	} {
		f := newInvitations()
		err := f.delete().Execute(as(tt.user), tt.inv.ID)
		wantCalls := append(lockedInvitation(tt.user, tt.inv, domain.ActionInvitationDelete),
			fmt.Sprintf("DeleteInvitation %s by %s at %s", tt.inv.ID, tt.user.ID, clockNow.Format(time.RFC3339Nano)))
		if err != nil || f.tx.calls != 1 {
			t.Errorf("%s: Execute() = %v in %d transactions; want nil in one", tt.inv.Email, err, f.tx.calls)
		}
		sharedtest.WantWrites(t, f.log.calls, wantCalls...)
		if !slices.EqualFunc(f.invitations.invitations, tt.left, func(a, b domain.Invitation) bool { return a.ID == b.ID }) {
			t.Errorf("%s: left %+v, want %+v", tt.inv.Email, f.invitations.invitations, tt.left)
		}
	}
}

// Each refusal and failure is the answer, and nothing is deleted: an
// invitation not there, deleted meanwhile, of a workspace deleted meanwhile
// or not visible is workspace.invitation_not_found; a member's forbidden.
// A failure is itself, never a 404.
func TestDeleteWorkspaceInvitationRefusals(t *testing.T) {
	failure := errors.New("connection reset")
	stranger := uuid.NewV7()
	tests := []struct {
		name  string
		user  app.AccountState
		id    uuid.UUID
		set   func(f *invitationsFixture)
		want  error
		steps []string // how far it got, as lockPath.WantGotTo has it
	}{
		{"no such invitation", alice, stranger, nil, domain.ErrInvitationNotFound, underTheLock},
		{"acme deleted while the lock waited", alice, carolToAcme.ID,
			func(f *invitationsFixture) { f.invitations.lockErrs = map[string]error{"acme": app.ErrNotFound} }, domain.ErrInvitationNotFound, underTheLock},
		{"deleted while the lock waited", alice, carolToAcme.ID,
			func(f *invitationsFixture) {
				f.invitations.onLock = func() { f.invitations.invitations = []domain.Invitation{daveToAcme, erinToBeta} }
			},
			domain.ErrInvitationNotFound, underTheLock},
		{"not visible", carol, carolToAcme.ID, nil, domain.ErrInvitationNotFound, underTheLock},
		{"a member", bob, daveToAcme.ID, func(f *invitationsFixture) { f.auth.errs = map[grantKey]error{{bob.ID, acme.ID}: shared.Forbidden()} },
			shared.Forbidden(), underTheLock},
		{"the read failed", alice, carolToAcme.ID, func(f *invitationsFixture) { f.invitations.readErr = failure }, failure, underTheLock},
		{"the workspace's lock failed", alice, carolToAcme.ID,
			func(f *invitationsFixture) { f.invitations.lockErrs = map[string]error{"acme": failure} }, failure, underTheLock},
		{"the invitation's lock failed", alice, carolToAcme.ID,
			func(f *invitationsFixture) { f.invitations.onLock = func() { f.invitations.readErr = failure } }, failure, underTheLock},
		{"the Authorizer failed", alice, carolToAcme.ID,
			func(f *invitationsFixture) { f.auth.errs = map[grantKey]error{{alice.ID, acme.ID}: failure} }, failure, underTheLock},
		{"the write failed", alice, carolToAcme.ID, func(f *invitationsFixture) { f.invitations.writeErr = failure }, failure,
			[]string{"Authorize", "DeleteInvitation " + carolToAcme.ID.String()}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			f := newInvitations()
			if tt.set != nil {
				tt.set(f)
			}
			err := f.delete().Execute(as(tt.user), tt.id)
			if !errors.Is(err, tt.want) || (tt.want == failure && errors.Is(err, domain.ErrInvitationNotFound)) {
				t.Errorf("Execute() = %v, want %v", err, tt.want)
			}
			lockPath.WantGotTo(t, f.log.calls, tt.steps...)
		})
	}
	f := newInvitations()
	if err := f.delete().Execute(context.Background(), carolToAcme.ID); !errors.Is(err, shared.Unauthenticated()) || len(f.log.calls) != 0 {
		t.Errorf("Execute() without an actor = %v, calls %q; want 401 unauthorized and no call", err, f.log.calls)
	}
}
