package postgresadapter

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/notification/adapter/postgres/gen"
)

func (s *Store) DeletionScopeStamp(ctx context.Context, projects []uuid.UUID, actor uuid.UUID, own bool) (string, error) {
	return s.queries(ctx).DeletionScopeStamp(ctx, gen.DeletionScopeStampParams{ProjectIds: projects, OwnOnly: own, ActorID: actor})
}
