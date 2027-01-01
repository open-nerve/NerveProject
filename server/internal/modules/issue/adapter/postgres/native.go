package postgresadapter

import (
	"context"
	"slices"
	"uuid"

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

func (s *Store) NativeTree(ctx context.Context, ids []uuid.UUID) ([]app.NativeNode, error) {
	rows, err := s.queries(ctx).NativeTree(ctx, ids)
	if err != nil {
		return nil, err
	}
	if len(rows) != len(ids) {
		return nil, shared.ErrNotVisible
	}
	result := make([]app.NativeNode, len(rows))
	for i, r := range rows {
		result[i] = app.NativeNode(r)
	}
	return result, nil
}

func (s *Store) NativeRelations(ctx context.Context, ids []uuid.UUID, lock bool) ([]app.NativeEdge, error) {
	if lock {
		if _, err := s.queries(ctx).LockIssueRelationRows(ctx, ids); err != nil {
			return nil, err
		}
	}
	rows, err := s.queries(ctx).NativeRelations(ctx, ids)
	if err != nil {
		return nil, err
	}
	result := make([]app.NativeEdge, len(rows))
	for i, r := range rows {
		result[i] = app.NativeEdge(r)
	}
	return result, nil
}
