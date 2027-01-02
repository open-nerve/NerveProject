package project

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type Membership = app.ActiveMembership
type VisibleProject = app.VisibleProject

// OAuthProjects returns active memberships only. The caller first checks
// the workspace membership in the same snapshot.
func (p Provided) OAuthProjects(ctx context.Context, workspaceID, userID uuid.UUID) ([]Membership, error) {
	return p.store.OAuthProjects(ctx, workspaceID, userID)
}

// OAuthVisibleProjects is the additional metadata directory for a
// workspace role verified by the caller. It confers no work item grant.
func (p Provided) OAuthVisibleProjects(ctx context.Context, workspaceID, userID uuid.UUID, role shared.Role) ([]VisibleProject, error) {
	return p.store.OAuthVisibleProjects(ctx, workspaceID, userID, role)
}
