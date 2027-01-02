package asset

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
)

type ScopeEffect = app.ScopeEffect

func (p Provided) ScopeEffects(ctx context.Context, workspace, project uuid.UUID, lock bool) ([]ScopeEffect, error) {
	return app.ScopeEffects(ctx, p.store, workspace, project, lock)
}
