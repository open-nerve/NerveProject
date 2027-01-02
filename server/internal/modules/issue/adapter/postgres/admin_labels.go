package postgresadapter

import (
	"context"
	"uuid"
)

func (s *Store) LabelDetachments(ctx context.Context, labels []uuid.UUID) ([]uuid.UUID, error) {
	return s.queries(ctx).LabelDetachments(ctx, labels)
}
