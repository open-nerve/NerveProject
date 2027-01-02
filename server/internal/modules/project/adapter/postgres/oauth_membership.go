package postgresadapter

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func (s *Store) OAuthProjects(ctx context.Context, workspaceID, userID uuid.UUID) ([]app.ActiveMembership, error) {
	rows, err := s.queries(ctx).OAuthProjects(ctx, gen.OAuthProjectsParams{WorkspaceID: workspaceID, UserID: userID})
	if err != nil {
		return nil, err
	}
	out := make([]app.ActiveMembership, len(rows))
	for i, r := range rows {
		out[i] = app.ActiveMembership{
			ProjectID: r.ProjectID, Role: shared.Role(r.Role), Epoch: r.MembershipEpoch,
			Name: r.Name, Identifier: r.Identifier, Timezone: r.Timezone, CreatedAt: r.CreatedAt, Archived: r.Archived,
			GuestViewAll: r.GuestViewAllFeatures, CycleView: r.CycleView, ModuleView: r.ModuleView, IssueViewsView: r.IssueViewsView, IntakeView: r.IntakeView,
		}
	}
	return out, nil
}

func (s *Store) OAuthVisibleProjects(ctx context.Context, workspaceID, userID uuid.UUID, role shared.Role) ([]app.VisibleProject, error) {
	v := domain.VisibilityOf(role)
	rows, err := s.queries(ctx).OAuthVisibleProjects(ctx, gen.OAuthVisibleProjectsParams{WorkspaceID: workspaceID, UserID: userID, SeesAll: v.All, SeesPublic: v.Public})
	if err != nil {
		return nil, err
	}
	out := make([]app.VisibleProject, len(rows))
	for i, r := range rows {
		out[i] = app.VisibleProject(r)
	}
	return out, nil
}

func (s *Store) PermissionUsersForProject(ctx context.Context, projectID uuid.UUID) ([]uuid.UUID, error) {
	return s.queries(ctx).PermissionUsersForProject(ctx, projectID)
}
