package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
)

// withProfileImages is u with its images signed, as it is shown to itself,
// read in the transaction of ctx: GetMe's snapshot, or UpdateMe's own, which
// has just bound them.
func withProfileImages(ctx context.Context, reader ImageReader, u domain.User) (domain.User, error) {
	images, err := reader.ReadProfileImages(ctx, u.ID, []ProfileImageReference{{UserID: u.ID, AvatarAssetID: u.AvatarAssetID, CoverImageAssetID: u.CoverImageAssetID}})
	if err != nil {
		return domain.User{}, err
	}
	find := func(id *uuid.UUID) *domain.ImageURL {
		if id != nil {
			if image, ok := images[*id]; ok {
				return &image
			}
		}
		return nil
	}
	u.Avatar = find(u.AvatarAssetID)
	u.CoverImage = find(u.CoverImageAssetID)
	return u, nil
}
