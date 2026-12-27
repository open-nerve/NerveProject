package postgresadapter

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

// ImageReferences are the images of the accounts, which name assets and do not keep
// them: the purge of the assets lets go of them first (images.sql).
func (s *Store) ImageReferences() purge.Referrer {
	return purge.Referrer{
		Keys: []purge.ForeignKey{
			{Schema: "public", Table: "users", Constraint: "users_avatar_asset_fk", Column: "avatar_asset_id", Parent: "file_assets"},
			{Schema: "public", Table: "users", Constraint: "users_cover_image_asset_fk", Column: "cover_image_asset_id", Parent: "file_assets"},
		},
		Detach: func(ctx context.Context, ids []uuid.UUID) error {
			q := s.queries(ctx)
			return postgres.DetachReferences(ctx, ids, q.LockImageReferenceOwners, q.DetachImageReferences)
		},
	}
}
