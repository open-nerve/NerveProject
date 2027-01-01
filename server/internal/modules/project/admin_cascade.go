package project

import (
	"context"
	"time"
	"uuid"
)

func (p Provided) AdminWorkspaceProjects(ctx context.Context, w uuid.UUID) ([]uuid.UUID, []time.Time, error) {
	return p.store.AdminWorkspaceProjects(ctx, w)
}
