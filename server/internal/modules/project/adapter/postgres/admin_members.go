package postgresadapter

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func (s *Store) AdminMemberships(ctx context.Context, workspace, user, project uuid.UUID) ([]app.AdminMembership, error) {
	p := gen.AdminProjectMembershipsParams{WorkspaceID: workspace, MemberID: user}
	if project != uuid.Nil() {
		p.ProjectID = &project
	}
	rows, err := s.queries(ctx).AdminProjectMemberships(ctx, p)
	if err != nil {
		return nil, err
	}
	out := make([]app.AdminMembership, len(rows))
	for i, r := range rows {
		out[i] = app.AdminMembership{ID: r.ID, Project: r.ProjectID, Account: r.MemberID, Role: shared.Role(r.Role), Active: r.IsActive, Epoch: r.MembershipEpoch,
			UpdatedAt: r.UpdatedAt, Identifier: r.Identifier, Archived: r.Archived}
	}
	return out, nil
}
