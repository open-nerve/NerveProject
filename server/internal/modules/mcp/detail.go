package mcp

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

type (
	DetailRow    = app.DetailRow
	DetailPort   = app.DetailPort
	DetailTarget = app.DetailTarget
	DetailItem   = app.DetailItem
)

func (Contracts) Detail(ctx context.Context, q Query, p DetailPort) (Answer, error) {
	return app.Detail(ctx, q, p)
}

func (Contracts) LocateIssue(ctx context.Context, q Query, p DetailPort, raw string) (DetailItem, error) {
	return app.LocateIssue(ctx, q, p, raw)
}
