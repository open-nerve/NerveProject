package postgresadapter

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/adapter/postgres/gen"
)

func (s *Store) DeletionScopeStamp(ctx context.Context, projects []uuid.UUID, ws uuid.UUID) (string, error) {
	return s.queries(ctx).DeletionScopeStamp(ctx, gen.DeletionScopeStampParams{ProjectIds: projects, WorkspaceID: ws})
}
