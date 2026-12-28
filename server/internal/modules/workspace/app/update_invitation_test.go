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

func (f *invitationsFixture) update() *app.UpdateWorkspaceInvitation {
	return app.NewUpdateWorkspaceInvitation(app.UpdateInvitationDeps{Invitations: f.invitations, Auth: f.auth, Tx: f.tx, Clock: sharedtest.Clock{At: clockNow}, MAC: f.mac})
}

// UpdateWorkspaceInvitation reads the invitation, locks its workspace FOR
// SHARE, locks the invitation, decides, then writes the role, all in one
// transaction (M3 design 3.6); the answer is the row as stored, with its
// token. Two admins, two workspaces.
func TestUpdateWorkspaceInvitationLocksThenDecidesThenWrites(t *testing.T) {
	for _, tt := range []struct {
		user app.AccountState
		inv  domain.Invitation
		role shared.Role
	}{{alice, carolToAcme, shared.RoleGuest}, {alice, carolToAcme, shared.RoleAdmin}, {bob, erinToBeta, shared.RoleMember}} {
		t.Run(fmt.Sprintf("%s to %d", tt.inv.Email, tt.role), func(t *testing.T) {
			f := newInvitations()
			got, err := f.update().Execute(as(tt.user), tt.inv.ID, tt.role)
			want := tt.inv
			want.Role = tt.role
			if err != nil || !sameInvitations([]domain.InvitationWithToken{got}, []domain.InvitationWithToken{withToken(f.mac, want)}) {
				t.Errorf("Execute() = %+v, %v; want %+v", got, err, withToken(f.mac, want))
			}
			wantCalls := append(lockedInvitation(tt.user, tt.inv, domain.ActionInvitationUpdate),
				fmt.Sprintf("UpdateInvitationRole %s to %d by %s at %s", tt.inv.ID, tt.role, tt.user.ID, clockNow.Format(time.RFC3339Nano)))
			if f.tx.Calls != 1 {
				t.Errorf("%d transactions, want one", f.tx.Calls)
			}
			sharedtest.WantWrites(t, f.log.calls, wantCalls...)
		})
	}
}

// Each refusal and failure is the answer, and no role is written. The
// role's check comes first. An invitation not there, deleted meanwhile, of
// a workspace deleted meanwhile or not visible is
// workspace.invitation_not_found, and so, before any decision, is one of
// another workspace when read again under the lock (M3 design 3.6
// convention 2), though the caller is that one's admin too; a member's
// forbidden comes before any check of the invitation; then a declined
// invitation, also declined while the lock waited, is
// workspace.invitation_responded. A failure is itself, never a 404.
func TestUpdateWorkspaceInvitationRefusals(t *testing.T) {
	failure := errors.New("connection reset")
	forbidBob := func(f *invitationsFixture) {
		f.auth.Fail(bob.ID, acme.ID, shared.Forbidden())
	}
	stranger := uuid.NewV7()
	tests := []struct {
		name  string
		user  app.AccountState
		id    uuid.UUID
		role  shared.Role
		set   func(f *invitationsFixture)
		want  error
		steps []string // how far it got, as lockPath.WantGotTo has it
	}{
		{"a role outside the three", alice, carolToAcme.ID, 10, nil,
			shared.Invalid(shared.FieldError{Field: "role", Code: shared.FieldInvalidFormat, Message: "is not 5, 15 or 20"}), nil},
		{"no such invitation", alice, stranger, shared.RoleGuest, nil, domain.ErrInvitationNotFound, underTheLock},
		{"acme deleted while the lock waited", alice, carolToAcme.ID, shared.RoleGuest,
			func(f *invitationsFixture) { f.invitations.lockErrs = map[string]error{"acme": app.ErrNotFound} }, domain.ErrInvitationNotFound, underTheLock},
		{"deleted while the lock waited", alice, carolToAcme.ID, shared.RoleGuest,
			func(f *invitationsFixture) {
				f.invitations.onLock = func() { f.invitations.invitations = []domain.Invitation{daveToAcme, erinToBeta} }
			},
			domain.ErrInvitationNotFound, underTheLock},
		{"of beta when read again under the lock", alice, carolToAcme.ID, shared.RoleGuest,
			func(f *invitationsFixture) {
				f.auth.Grants[sharedtest.Who{alice.ID, beta.ID}] = shared.Grant{WorkspaceRole: shared.RoleAdmin}
				f.invitations.onLock = func() { f.invitations.invitations[0].WorkspaceID = beta.ID }
			},
			domain.ErrInvitationNotFound, underTheLock},
		{"not visible", carol, carolToAcme.ID, shared.RoleGuest, nil, domain.ErrInvitationNotFound, underTheLock},
		{"a member", bob, carolToAcme.ID, shared.RoleGuest, forbidBob, shared.Forbidden(), underTheLock},
		{"a member, of a declined one", bob, daveToAcme.ID, shared.RoleGuest, forbidBob, shared.Forbidden(), underTheLock},
		{"a declined one", alice, daveToAcme.ID, shared.RoleMember, nil, domain.ErrInvitationResponded, underTheLock},
		{"declined while the lock waited", alice, carolToAcme.ID, shared.RoleGuest,
			func(f *invitationsFixture) {
				f.invitations.onLock = func() { f.invitations.invitations[0].RespondedAt = &declined }
			},
			domain.ErrInvitationResponded, underTheLock},
		{"the read failed", alice, carolToAcme.ID, shared.RoleGuest, func(f *invitationsFixture) { f.invitations.readErr = failure }, failure, underTheLock},
		{"the workspace's lock failed", alice, carolToAcme.ID, shared.RoleGuest,
			func(f *invitationsFixture) { f.invitations.lockErrs = map[string]error{"acme": failure} }, failure, underTheLock},
		{"the invitation's lock failed", alice, carolToAcme.ID, shared.RoleGuest,
			func(f *invitationsFixture) { f.invitations.onLock = func() { f.invitations.readErr = failure } }, failure, underTheLock},
		{"the Authorizer failed", alice, carolToAcme.ID, shared.RoleGuest,
			func(f *invitationsFixture) { f.auth.Fail(alice.ID, acme.ID, failure) }, failure, underTheLock},
		{"the write failed", alice, carolToAcme.ID, shared.RoleGuest, func(f *invitationsFixture) { f.invitations.writeErr = failure }, failure,
			[]string{"Authorize", "UpdateInvitationRole " + carolToAcme.ID.String()}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			f := newInvitations()
			if tt.set != nil {
				tt.set(f)
			}
			got, err := f.update().Execute(as(tt.user), tt.id, tt.role)
			if !errors.Is(err, tt.want) || got != (domain.InvitationWithToken{}) {
				t.Errorf("Execute() = %+v, %v; want no invitation and %v", got, err, tt.want)
			}
			if tt.want == failure && errors.Is(err, domain.ErrInvitationNotFound) {
				t.Errorf("Execute() = %v, which is also workspace.invitation_not_found", err)
			}
			lockPath.WantGotTo(t, f.log.calls, tt.steps...)
		})
	}
	f := newInvitations()
	if _, err := f.update().Execute(context.Background(), carolToAcme.ID, shared.RoleGuest); !errors.Is(err, shared.Unauthenticated()) ||
		len(f.log.calls) != 0 {
		t.Errorf("Execute() without an actor = %v, calls %q; want 401 unauthorized and no call", err, f.log.calls)
	}
}
