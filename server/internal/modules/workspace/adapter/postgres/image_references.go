package postgresadapter

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

// ImageReferences are the workspaces' logos, which name assets and do not keep
// them: the purge of the assets lets go of them first (images.sql).
func (s *Store) ImageReferences() purge.Referrer {
	return purge.Referrer{
		Keys: []purge.ForeignKey{
			{Schema: "public", Table: "workspaces", Constraint: "workspaces_logo_asset_fk", Column: "logo_asset_id", Parent: "file_assets"},
		},
		Detach: func(ctx context.Context, ids []uuid.UUID) error {
			q := s.queries(ctx)
			return postgres.DetachReferences(ctx, ids, q.LockImageReferenceOwners, q.DetachImageReferences)
		},
	}
}
