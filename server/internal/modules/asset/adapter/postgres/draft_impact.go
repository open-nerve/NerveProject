package postgresadapter

import (
	"context"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

func (s *Store) DraftRemoval(ctx context.Context, q app.DraftAssetRequest, at time.Time, lock bool) ([]app.DraftFileEffect, error) {
	p := gen.DraftRemovalEffectsParams{DraftID: q.DraftID, At: &at}
	if lock {
		if _, err := s.queries(ctx).LockDraftRemovalEffects(ctx, gen.LockDraftRemovalEffectsParams(p)); err != nil {
			return nil, err
		}
	}
	rows, err := s.queries(ctx).DraftRemovalEffects(ctx, p)
	if err != nil {
		return nil, err
	}
	out := make([]app.DraftFileEffect, len(rows))
	for n, r := range rows {
		sameProject := r.ProjectID == nil && q.OldProjectID == nil || r.ProjectID != nil && q.OldProjectID != nil && *r.ProjectID == *q.OldProjectID
		if !sameProject || r.WorkspaceID == nil || *r.WorkspaceID != q.WorkspaceID || r.UserID != q.ActorID {
			return nil, domain.ErrAssetNotFound
		}
		out[n] = app.DraftFileEffect{ID: r.ID, Revision: r.StorageRevision, Bound: r.BoundAt != nil, Ready: r.IsUploaded, Move: false}
	}
	return out, nil
}
