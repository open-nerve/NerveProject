package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// VisibleProject is an actor's project membership and guest scope.
type VisibleProject struct {
	ID      uuid.UUID
	Role    shared.Role
	OwnOnly bool
}

// VisibleProjects reads ordinary and historical membership scopes in the read
// transaction carried by ctx.
type VisibleProjects interface {
	// Visible requires active, undeleted membership in an undeleted,
	// unarchived project. Workspace roles do not widen project guest scope.
	Visible(ctx context.Context, workspaceID, actorID uuid.UUID) ([]VisibleProject, error)
	// Historical retains active memberships despite project/member soft deletion
	// or archival. OwnOnly follows the project role and guest visibility flag.
	Historical(ctx context.Context, workspaceID, actorID uuid.UUID) ([]VisibleProject, error)
}

// ScopedProjects limits both directories before search, relation or
// activity queries. Historical membership alone grants no delegated access.
type ScopedProjects struct{ VisibleProjects }

func (s ScopedProjects) Visible(ctx context.Context, workspace, user uuid.UUID) ([]VisibleProject, error) {
	rows, err := s.VisibleProjects.Visible(ctx, workspace, user)
	return scopedProjects(ctx, workspace, user, rows), err
}

func (s ScopedProjects) Historical(ctx context.Context, workspace, user uuid.UUID) ([]VisibleProject, error) {
	rows, err := s.VisibleProjects.Historical(ctx, workspace, user)
	return scopedProjects(ctx, workspace, user, rows), err
}

func scopedProjects(ctx context.Context, workspace, user uuid.UUID, rows []VisibleProject) []VisibleProject {
	var out []VisibleProject
	for _, p := range rows {
		own, ok := shared.ProjectBoundary(ctx, user, workspace, p.ID)
		if ok {
			p.OwnOnly = p.OwnOnly || own
			out = append(out, p)
		}
	}
	return out
}
