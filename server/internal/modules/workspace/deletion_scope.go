package workspace

import (
	"context"
	"uuid"
)

// DeletionScopeStamp is opaque, including for personal records.
func (p Provided) DeletionScopeStamp(ctx context.Context, ws uuid.UUID) (string, error) {
	return p.store.DeletionScopeStamp(ctx, ws)
}
