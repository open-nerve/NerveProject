package app

import (
	"context"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
)

// withWorkspaceImages is list with its logos signed for viewer.
func withWorkspaceImages(ctx context.Context, reader ImageReader, viewer uuid.UUID, list []domain.Workspace) ([]domain.Workspace, error) {
	refs := make([]WorkspaceImageReference, len(list))
	for i, w := range list {
		refs[i] = WorkspaceImageReference{WorkspaceID: w.ID, LogoAssetID: w.LogoAssetID}
	}
	images, err := reader.ReadWorkspaceImages(ctx, viewer, refs)
	if err != nil {
		return nil, err
	}
	out := slices.Clone(list)
	for i := range out {
		out[i].Logo = nil
		if id := out[i].LogoAssetID; id != nil {
			if image, ok := images[*id]; ok {
				out[i].Logo = &image
			}
		}
	}
	return out, nil
}

// withMemberAvatars is members with their avatars signed for viewer. A write
// that answers a member holds no lock of his account (M3 design 3.6 convention
// 1): an avatar replaced since it read his profile is left out, not looked up
// again.
func withMemberAvatars(ctx context.Context, reader MemberAvatarReader, viewer uuid.UUID, members []domain.Member) ([]domain.Member, error) {
	refs := make([]MemberAvatarReference, len(members))
	for i, m := range members {
		refs[i] = MemberAvatarReference{UserID: m.User.ID, AssetID: m.User.AvatarAssetID}
	}
	images, err := reader.ReadMemberAvatars(ctx, viewer, refs)
	if err != nil {
		return nil, err
	}
	out := slices.Clone(members)
	for i := range out {
		out[i].User.Avatar = nil
		if id := out[i].User.AvatarAssetID; id != nil {
			if image, ok := images[*id]; ok {
				out[i].User.Avatar = &image
			}
		}
	}
	return out, nil
}
