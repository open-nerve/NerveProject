package app

import (
	"context"
	"slices"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

type DraftFileEffect struct {
	ID                 uuid.UUID
	Revision           int64
	Bound, Ready, Move bool
}

type DraftEffectStore interface {
	AssetLocker
	DraftAssetReader
	FindAssets(context.Context, []uuid.UUID) ([]domain.Asset, error)
	DraftRemoval(context.Context, DraftAssetRequest, time.Time, bool) ([]DraftFileEffect, error)
}

// A preview and the mover use the same complete selector and placement
// checks. Only the lock-time pass is allowed to request a row lock.
func DraftEffects(ctx context.Context, store DraftEffectStore, q DraftAssetRequest, lock, remove bool, at time.Time) ([]DraftFileEffect, error) {
	if remove {
		return store.DraftRemoval(ctx, q, at, lock)
	}
	load := func(ctx context.Context, ids []uuid.UUID) ([]domain.Asset, error) {
		if lock {
			return lockAssetSet(ctx, store, ids)
		}
		ids = slices.Compact(slices.SortedFunc(slices.Values(ids), uuid.UUID.Compare))
		var all []domain.Asset
		for batch := range slices.Chunk(ids, assetSetBatch) {
			rows, err := store.FindAssets(ctx, batch)
			if err != nil {
				return nil, err
			}
			if len(rows) != len(batch) {
				return nil, domain.ErrAssetNotFound
			}
			slices.SortFunc(rows, func(a, b domain.Asset) int { return a.ID.Compare(b.ID) })
			all = append(all, rows...)
		}
		return all, nil
	}
	rows, err := selectDraftAssets(ctx, q, store, load)
	if err != nil {
		return nil, err
	}
	images := assetIDSet(q.ImageIDs)
	result := make([]DraftFileEffect, 0, len(rows))
	for _, row := range rows {
		_, move := draftMovement(q, row, images[row.ID])
		result = append(result, DraftFileEffect{ID: row.ID, Revision: row.StorageRevision, Bound: row.BoundAt != nil, Ready: row.Published(), Move: move})
	}
	return result, nil
}

func draftMovement(q DraftAssetRequest, row domain.Asset, image bool) (bind, move bool) {
	bind = row.BoundAt == nil && (image || q.Publish && row.Purpose == domain.DraftIssueAttachment)
	return bind, q.Publish || row.Placement.ProjectID != contentProjectID(q.NewProjectID) || bind
}
