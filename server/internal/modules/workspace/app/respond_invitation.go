package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
)

// responder is what accepting and declining an invitation share (M3 design
// 3.8): the caller answers for himself, account level, without the
// Authorizer (6.4). The link's token is checked before anything is read, so
// the answer to a wrong one cannot depend on the invitation's existence.
// Then, in the transaction, in the order of 3.6: the caller's account row,
// before every other row (conventions 1 and 6), by the lock of each answer,
// its state and address read under it; the invitation read for its workspace;
// the workspace, by the lock the response passes; the invitation FOR UPDATE,
// read again. Only then are the addresses compared, the one read under the
// account's lock with the invitation's, then whether the invitation was
// answered: an address that is not the invitation's writes nothing.
type responder struct {
	invitations InvitationLocker
	tokens      invitationTokens
}

// checkToken is workspace.invitation_not_found unless token is the
// invitation id's.
func (r responder) checkToken(id uuid.UUID, token string) error {
	if !r.tokens.valid(id, token) {
		return domain.ErrInvitationNotFound
	}
	return nil
}

// lock takes the locks after the caller's account, whose address is email, in
// the transaction ctx carries, and returns the invitation as read under them:
// workspace.invitation_not_found for an invitation not there or deleted
// meanwhile, or whose workspace is, workspace.invitation_email_mismatch for
// another address, workspace.invitation_responded for a declined invitation.
func (r responder) lock(ctx context.Context, email string, id uuid.UUID,
	lockWorkspace func(ctx context.Context, id uuid.UUID) error) (domain.Invitation, error) {
	inv, err := readInvitation(ctx, r.invitations, id)
	if err != nil {
		return domain.Invitation{}, err
	}
	if inv, err = lockInvitation(ctx, r.invitations, lockWorkspace, inv); err != nil {
		return domain.Invitation{}, err
	}
	switch {
	case email != inv.Email:
		return domain.Invitation{}, domain.ErrInvitationEmailMismatch
	case inv.Responded():
		return domain.Invitation{}, domain.ErrInvitationResponded
	}
	return inv, nil
}
