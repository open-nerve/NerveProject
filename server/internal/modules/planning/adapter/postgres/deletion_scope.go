package postgresadapter

import (
	"context"
	"uuid"
)

func (s *Store) DeletionScopeStamp(ctx context.Context, projects []uuid.UUID) (string, error) {
	return s.queries(ctx).DeletionScopeStamp(ctx, projects)
}
