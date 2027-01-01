package postgresadapter

import (
	"context"
	"time"
	"uuid"
)

func (s *Store) AdminWorkspaceProjects(ctx context.Context, w uuid.UUID) ([]uuid.UUID, []time.Time, error) {
	rows, err := s.queries(ctx).AdminWorkspaceProjects(ctx, w)
	var ids []uuid.UUID
	var revisions []time.Time
	for _, r := range rows {
		ids = append(ids, r.ID)
		revisions = append(revisions, r.UpdatedAt)
	}
	return ids, revisions, err
}
