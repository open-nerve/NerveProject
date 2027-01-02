package postgresadapter

import (
	"context"
	"uuid"
)

func (s *Store) DeletionScopeStamp(ctx context.Context, ws uuid.UUID) (string, error) {
	return s.queries(ctx).DeletionScopeStamp(ctx, ws)
}
