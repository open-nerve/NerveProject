package postgresadapter

import (
	"context"
	"fmt"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
)

func (s *Store) AssetProjectFacts(ctx context.Context, ids []uuid.UUID) ([]app.AssetParent, error) {
	rows, err := s.queries(ctx).AssetProjectFacts(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("read asset project facts: %w", err)
	}
	out := make([]app.AssetParent, 0, len(rows))
	for _, r := range rows {
		out = append(out, app.AssetParent{ID: r.ID, DeletedAt: r.DeletedAt, DeletedByID: r.DeletedByID})
	}
	return out, nil
}
