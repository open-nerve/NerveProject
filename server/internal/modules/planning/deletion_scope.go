package planning

import (
	"context"
	"uuid"
)

// DeletionScopeStamp is opaque, including for personal records.
func (p Provided) DeletionScopeStamp(ctx context.Context, projects []uuid.UUID) (string, error) {
	return p.store.DeletionScopeStamp(ctx, projects)
}
