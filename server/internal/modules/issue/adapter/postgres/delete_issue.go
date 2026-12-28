package postgresadapter

import (
	"context"
	"fmt"
	"uuid"
)

// Subtree reads the undeleted work item id and each undeleted work item
// under it, however deep, archived ones too, in id order (M4 design 3.6,
// 3.9).
func (s *Store) Subtree(ctx context.Context, id uuid.UUID) ([]uuid.UUID, error) {
	ids, err := s.queries(ctx).IssueSubtree(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("read the work items under work item %s: %w", id, err)
	}
	return ids, nil
}
