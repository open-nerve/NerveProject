package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// UpdateInvitationDeps are UpdateWorkspaceInvitation's collaborators.
type UpdateInvitationDeps struct {
	Invitations InvitationUpdater
	Auth        shared.Authorizer
	Tx          shared.TxManager
	Clock       Clock
	MAC         InvitationMAC
}

// UpdateWorkspaceInvitation changes an invitation's role: PATCH
// /api/v0/workspace-invitations/{invitation_id}.
type UpdateWorkspaceInvitation struct {
	d      UpdateInvitationDeps
	tokens invitationTokens
}

// NewUpdateWorkspaceInvitation returns the use case.
func NewUpdateWorkspaceInvitation(d UpdateInvitationDeps) *UpdateWorkspaceInvitation {
	return &UpdateWorkspaceInvitation{d: d, tokens: invitationTokens{mac: d.MAC}}
}

// Execute checks role, then in one transaction (M3 design 3.6): the
// invitation read for its workspace, the workspace FOR SHARE, the invitation
// FOR UPDATE read again, the decision on workspace_invitation.update, then,
// for a caller allowed to change it, a declined invitation is
// workspace.invitation_responded; then the change, at the time the clock
// gives under the locks. Only admins change invitations, so the role is
// never above the changer's (3.8). The answer carries the token.
func (u *UpdateWorkspaceInvitation) Execute(ctx context.Context, id uuid.UUID, role shared.Role) (domain.InvitationWithToken, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return domain.InvitationWithToken{}, err
	}
	if err := domain.CheckMemberRole(role); err != nil {
		return domain.InvitationWithToken{}, err
	}
	var updated domain.Invitation
	err = u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		inv, err := readInvitation(ctx, u.d.Invitations, id)
		if err != nil {
			return err
		}
		if inv, err = lockInvitation(ctx, u.d.Invitations, u.d.Invitations.ShareWorkspace, inv); err != nil {
			return err
		}
		if _, err := decide(ctx, u.d.Auth, actor, domain.ActionInvitationUpdate, inv.WorkspaceID, domain.ErrInvitationNotFound); err != nil {
			return err
		}
		if inv.Responded() {
			return domain.ErrInvitationResponded
		}
		if err := protectMemberAdmin(ctx, actor); err != nil {
			return err
		}
		updated, err = u.d.Invitations.UpdateInvitationRole(ctx, inv.ID, role, actor.UserID, u.d.Clock.Now())
		return err
	})
	if err != nil {
		return domain.InvitationWithToken{}, err
	}
	return domain.InvitationWithToken{Invitation: updated, Token: u.tokens.of(updated.ID)}, nil
}
