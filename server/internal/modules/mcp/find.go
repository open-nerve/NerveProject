package mcp

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

type (
	FindRequest = app.FindRequest
	FoundItem   = app.FoundItem
	FoundPage   = app.FoundPage
)

func (Contracts) Find(ctx context.Context, q Query, p app.Finder) (Answer, error) {
	return app.Find(ctx, q, p)
}
