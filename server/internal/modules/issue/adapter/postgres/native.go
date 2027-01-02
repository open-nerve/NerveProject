package postgresadapter

import (
	"context"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func (s *Store) LockNativeIssues(ctx context.Context, ids []uuid.UUID) error {
	locked, err := s.queries(ctx).LockNativeIssues(ctx, ids)
	if err != nil {
		return err
	}
	if !slices.Equal(ids, locked) {
		return shared.ErrNotVisible
	}
	return nil
}

func (s *Store) NativeTree(ctx context.Context, q app.NativeTreeQuery) ([]app.NativeNode, error) {
	rows, err := s.queries(ctx).NativeTree(ctx, gen.NativeTreeParams{IssueIds: q.Issues, ProjectID: q.Project, ActorID: q.Actor, OwnOnly: q.OwnOnly})
	if err != nil {
		return nil, err
	}
	if len(rows) != len(q.Issues) {
		return nil, shared.ErrNotVisible
	}
	result := make([]app.NativeNode, len(rows))
	for i, r := range rows {
		result[i] = app.NativeNode(r)
	}
	return result, nil
}

func (s *Store) NativeRelations(ctx context.Context, ids []uuid.UUID) ([]app.NativeEdge, error) {
	rows, err := s.queries(ctx).NativeRelations(ctx, ids)
	if err != nil || len(rows) == 0 {
		return nil, err
	}
	ends := make([]uuid.UUID, 0, 2*len(rows))
	for _, r := range rows {
		ends = append(ends, r.IssueID, r.RelatedIssueID)
	}
	places, err := s.NavigationIssuePlaces(ctx, slices.Compact(slices.SortedFunc(slices.Values(ends), uuid.UUID.Compare)))
	if err != nil {
		return nil, err
	}
	result := make([]app.NativeEdge, len(rows))
	for i, r := range rows {
		a, ok := places[r.IssueID]
		b, other := places[r.RelatedIssueID]
		if !ok || !other || a.WorkspaceID != b.WorkspaceID {
			return nil, shared.ErrNotVisible
		}
		result[i] = app.NativeEdge{ID: r.ID, IssueID: r.IssueID, RelatedIssueID: r.RelatedIssueID, ProjectID: a.ProjectID, RelatedProjectID: b.ProjectID}
	}
	return result, nil
}
