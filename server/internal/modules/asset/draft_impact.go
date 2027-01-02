package asset

import (
	"context"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
)

type DraftFileEffect = app.DraftFileEffect

func (p Provided) DraftEffects(ctx context.Context, q DraftAssetRequest, lock, remove bool, at time.Time) ([]DraftFileEffect, error) {
	return app.DraftEffects(ctx, p.store, q, lock, remove, at)
}
