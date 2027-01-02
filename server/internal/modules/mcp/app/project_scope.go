package app

import (
	"context"
	"uuid"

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

// CoversTarget checks the actual branch projection, not just the grant's
// original project selection. Unassigned drafts and files require coverage
// on every project. A specific target only needs its own local permissions.
func (q Query) CoversTarget(project uuid.UUID, rights ...string) bool {
	if project == uuid.Nil() && (!q.AllProjects || len(q.Projects) != len(q.FullProjects())) {
		return false
	}
	found := false
	for _, p := range q.Projects {
		if project != uuid.Nil() && p.ID != project {
			continue
		}
		for _, key := range rights {
			if !p.Keys[key] {
				return false
			}
		}
		found = true
	}
	return found
}
