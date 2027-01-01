package app

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Scoped intersects the original business user's native reads with this
// connection's current grant for the requested branch.
func (q Query) Scoped(ctx context.Context, right string) context.Context {
	allowed := q.Allowed(right)
	projects := make([]shared.ProjectGrant, len(allowed))
	for i, p := range allowed {
		projects[i] = shared.ProjectGrant{ProjectID: p.ID, OwnOnly: p.OwnOnly}
	}
	return shared.WithProjectScope(ctx, q.User, q.Workspace, projects)
}
