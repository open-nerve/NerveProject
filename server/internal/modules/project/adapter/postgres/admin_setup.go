package postgresadapter

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
)

func (s *Store) ProjectNameTaken(ctx context.Context, workspace uuid.UUID, name string) (bool, error) {
	return s.queries(ctx).ProjectNameTaken(ctx, gen.ProjectNameTakenParams{WorkspaceID: workspace, Name: name})
}

func (s *Store) AdminProjectMembers(ctx context.Context, id uuid.UUID) ([]app.AdminMember, error) {
	rows, err := s.queries(ctx).AdminProjectMembers(ctx, id)
	if err != nil {
		return nil, err
	}
	out := make([]app.AdminMember, len(rows))
	for i, r := range rows {
		out[i] = app.AdminMember(r)
	}
	return out, nil
}
