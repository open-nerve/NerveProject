package app

import (
	"context"
	"errors"
	"slices"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type DraftAssetDeps struct {
	Locks  AssetLocker
	Reader DraftAssetReader
	Writer DraftAssetWriter
	Clock  Clock
	Events shared.EventPublisher
}
type DraftAssetMover struct{ d DraftAssetDeps }

func NewDraftAssetTransfer(d DraftAssetDeps) *DraftAssetMover { return &DraftAssetMover{d: d} }
func (u *DraftAssetMover) LockDraftAssets(ctx context.Context, q DraftAssetRequest) (time.Time, error) {
	if _, err := u.checked(ctx, q); err != nil {
		return time.Time{}, err
	}
	return u.d.Clock.Now(), nil
}
func (u *DraftAssetMover) MoveDraftAssets(ctx context.Context, q DraftAssetRequest, issueID uuid.UUID, at time.Time) error {
	if at.IsZero() || q.Publish != (issueID != uuid.Nil()) {
		return domain.ErrInvalidAsset
	}
	rows, err := u.checked(ctx, q)
	if err != nil {
		return err
	}
	images := assetIDSet(q.ImageIDs)
	moved := make([]domain.Asset, 0, len(rows))
	for _, row := range rows {
		bind, move := draftMovement(q, row, images[row.ID])
		if !move {
			continue
		}
		updated, err := u.d.Writer.MoveDraftAsset(ctx, DraftAssetWrite{
			AssetID: row.ID, IssueID: issueID, By: q.ActorID, ProjectID: q.NewProjectID,
			Bind: bind, Revision: row.StorageRevision, At: at,
		})
		if err != nil {
			return err
		}
		moved = append(moved, updated)
	}
	// Subscribers see the complete migrated set, under the caller's transaction
	// and parent locks. Existing draft bindings still become new issue attachments.
	for _, row := range moved {
		if err := publishAttachmentChange(ctx, u.d.Events, row, q.ActorID, at, true); err != nil {
			return err
		}
	}
	return nil
}

func (u *DraftAssetMover) checked(ctx context.Context, q DraftAssetRequest) ([]domain.Asset, error) {
	return selectDraftAssets(ctx, q, u.d.Reader, func(ctx context.Context, ids []uuid.UUID) ([]domain.Asset, error) {
		return lockAssetSet(ctx, u.d.Locks, ids)
	})
}

func selectDraftAssets(ctx context.Context, q DraftAssetRequest, reader DraftAssetReader, load func(context.Context, []uuid.UUID) ([]domain.Asset, error)) ([]domain.Asset, error) {
	if !validDraftAssetRequest(q) {
		return nil, domain.ErrInvalidAsset
	}
	ids := append([]uuid.UUID(nil), q.ImageIDs...)
	after := uuid.Nil()
	for {
		page, err := reader.DraftAssetIDs(ctx, q.DraftID, after, assetSetBatch)
		if err != nil {
			return nil, err
		}
		if len(page) > assetSetBatch {
			return nil, errors.New("draft asset directory exceeds its page limit")
		}
		for _, id := range page {
			if id.Compare(after) <= 0 {
				return nil, errors.New("draft asset directory is not strictly ascending")
			}
			after = id
		}
		ids = append(ids, page...)
		if len(page) < assetSetBatch {
			break
		}
	}
	rows, err := load(ctx, ids)
	if err != nil {
		return nil, err
	}
	// The cleanup deletes files without the draft's lock. One it came to since
	// the draft's were listed is not among them any more.
	images := assetIDSet(q.ImageIDs)
	rows = slices.DeleteFunc(rows, func(a domain.Asset) bool { return a.DeletedAt != nil && !images[a.ID] })
	if err := checkDraftAssetRows(q, rows); err != nil {
		return nil, err
	}
	return rows, nil
}
