package postgresadapter

import (
	"context"
	"slices"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

func (s *Store) DeletionEffects(ctx context.Context, q app.FileScope) ([]app.FileEffect, error) {
	p := gen.NativeAssetsParams{IssueIds: q.Issues, CommentID: optionalID(q.Comment), At: &q.At}
	if q.Lock {
		if _, ok := postgres.Tx(ctx); !ok {
			return nil, domain.ErrInvalidAsset
		}
		if _, err := s.queries(ctx).LockNativeAssets(ctx, gen.LockNativeAssetsParams(p)); err != nil {
			return nil, err
		}
	}
	rows, err := s.queries(ctx).NativeAssets(ctx, p)
	if err != nil {
		return nil, err
	}
	out := make([]app.FileEffect, len(rows))
	for n, v := range rows {
		if v.WorkspaceID == nil || *v.WorkspaceID != q.Workspace || v.ProjectID == nil || *v.ProjectID != q.Project || v.IssueID == nil {
			return nil, domain.ErrAssetNotFound
		}
		matchesComment := v.CommentID != nil && *v.CommentID == q.Comment && *v.IssueID == q.Issue
		if !matchesComment && !slices.Contains(q.Issues, *v.IssueID) {
			return nil, domain.ErrAssetNotFound
		}
		out[n] = app.FileEffect{ID: v.ID, Issue: *v.IssueID, Revision: v.StorageRevision, Bound: v.BoundAt != nil}
		if v.CommentID != nil {
			out[n].Comment = *v.CommentID
		}
	}
	return out, nil
}
