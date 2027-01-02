package mcp

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

type BriefRange = app.BriefRange
type BriefGroup = app.BriefGroup

func (Contracts) Brief(ctx context.Context, q Query, r app.BriefReader) (Answer, error) {
	return app.Brief(ctx, q, r)
}
