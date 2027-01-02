package asset

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

// UploadedPublication verifies the original staging reservation after the
// server sealed a new object. Cleanup can already have removed staging.
func (p Provided) UploadedPublication(ctx context.Context, target, candidate uuid.UUID) (bool, error) {
	if candidate == uuid.Nil() {
		return false, nil
	}
	row, err := p.store.FindAsset(ctx, target)
	if errors.Is(err, domain.ErrAssetNotFound) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return row.ID == target && row.Metadata.Origin == domain.OriginUpload && row.Published() && row.Metadata.Final.HandoffUploadID == candidate, nil
}
