package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type GetInvitationDeps struct {
	Invitations InvitationPreviewer
	Images      ImageReader
	ReadTx      shared.TxManager
	MAC         InvitationMAC
}

// GetWorkspaceInvitation shows an invitation to whoever holds its link, its
// workspace's logo signed: GET /api/v0/workspace-invitations/{invitation_id}.
type GetWorkspaceInvitation struct {
	d      GetInvitationDeps
	tokens invitationTokens
}

func NewGetWorkspaceInvitation(d GetInvitationDeps) *GetWorkspaceInvitation {
	return &GetWorkspaceInvitation{d: d, tokens: invitationTokens{mac: d.MAC}}
}

// Execute checks the link's token, before anything is read, then reads the
// invitation and its workspace's logo in one read-only snapshot, without a
// row lock. There is no caller: the link alone is the credential, and the
// invitation the logo's viewer.
func (u *GetWorkspaceInvitation) Execute(ctx context.Context, id uuid.UUID, token string) (domain.InvitationPreview, error) {
	if !u.tokens.valid(id, token) {
		return domain.InvitationPreview{}, domain.ErrInvitationNotFound
	}
	var out domain.InvitationPreview
	err := u.d.ReadTx.WithinTx(ctx, func(ctx context.Context) error {
		preview, err := u.d.Invitations.InvitationPreview(ctx, id)
		if err != nil {
			return invitationNotFound(err)
		}
		images, err := u.d.Images.ReadWorkspaceImages(ctx, id, []WorkspaceImageReference{{WorkspaceID: preview.WorkspaceID, LogoAssetID: preview.LogoAssetID}})
		if err != nil {
			return err
		}
		if preview.LogoAssetID != nil {
			if image, ok := images[*preview.LogoAssetID]; ok {
				preview.Logo = &image
			}
		}
		out = preview
		return nil
	})
	if err != nil {
		return domain.InvitationPreview{}, err
	}
	return out, nil
}
