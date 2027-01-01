package asset

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
)

type FileEffect = app.FileEffect
type FileScope = app.FileScope

func (p Provided) FileEffects(ctx context.Context, q FileScope) ([]FileEffect, error) {
	return app.FileEffects(ctx, p.store, q)
}
