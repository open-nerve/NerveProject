package postgresadapter

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
)

func (s *Store) ReadBrief(ctx context.Context, actor uuid.UUID, in app.BriefRange, projects []app.VisibleProject, states []uuid.UUID) ([]app.BriefGroup, error) {
	q := gen.IssueBriefParams{ActorID: actor, Project: in.Project, Focus: in.Focus, OpenStates: states, FirstDay: in.First, LastDay: in.Last}
	for _, p := range projects {
		q.ProjectIds = append(q.ProjectIds, p.ID)
		q.ProjectOwn = append(q.ProjectOwn, p.OwnOnly)
		q.LocalDays = append(q.LocalDays, in.Dates[p.ID])
	}
	rows, err := s.queries(ctx).IssueBrief(ctx, q)
	if err != nil {
		return nil, err
	}
	result := make([]app.BriefGroup, len(rows))
	for i, row := range rows {
		result[i] = app.BriefGroup(row)
	}
	return result, nil
}
