package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// DeclineInvitationDeps are DeclineWorkspaceInvitation's collaborators.
type DeclineInvitationDeps struct {
	Accounts    Accounts
	Invitations InvitationDecliner
	Tx          shared.TxManager
	Clock       Clock
	MAC         InvitationMAC
}

// DeclineWorkspaceInvitation answers an invitation to the caller's address
// with no: POST /api/v0/workspace-invitations/{invitation_id}/decline.
type DeclineWorkspaceInvitation struct {
	d         DeclineInvitationDeps
	responder responder
}

// NewDeclineWorkspaceInvitation returns the use case.
func NewDeclineWorkspaceInvitation(d DeclineInvitationDeps) *DeclineWorkspaceInvitation {
	return &DeclineWorkspaceInvitation{d: d, responder: responder{invitations: d.Invitations, tokens: invitationTokens{mac: d.MAC}}}
}

// Execute locks the caller's account FOR SHARE, 401 unauthorized for one
// deactivated or gone, then takes responder's locks, the workspace FOR SHARE:
// declining adds no membership, and the account's lock comes first all the
// same, so the two answers check the address alike and neither locks the
// account after a workspace (M3 design 3.8, 3.6 convention 1). Then it reads
// the clock and records the answer. The invitation stays, declined, and holds
// its address until an admin deletes it.
func (u *DeclineWorkspaceInvitation) Execute(ctx context.Context, id uuid.UUID, token string) error {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return err
	}
	if err := u.responder.checkToken(id, token); err != nil {
		return err
	}
	return u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		account, found, err := u.d.Accounts.ShareAccount(ctx, actor.UserID)
		switch {
		case err != nil:
			return err
		case !found || !account.Active:
			return shared.Unauthenticated()
		}
		inv, err := u.responder.lock(ctx, account.Email, id, u.d.Invitations.ShareWorkspace)
		if err != nil {
			return err
		}
		return u.d.Invitations.DeclineInvitation(ctx, inv.ID, account.ID, u.d.Clock.Now())
	})
}
