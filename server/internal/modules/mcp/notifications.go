package mcp

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

type InboxFilter = app.InboxFilter
type InboxItem = app.InboxItem

func (Contracts) Notifications(ctx context.Context, q Query, counts [2]int, read app.InboxRead) (Answer, error) {
	return app.Notifications(ctx, q, counts, read)
}

type InboxChange = app.InboxChange
type InboxEffect = app.InboxEffect
type InboxSelection = app.InboxSelection

func (Contracts) PlanNotifications(ctx context.Context, q Query, inspect app.InboxInspect) (OperationPlan, Answer, error) {
	return app.PlanNotifications(ctx, q, inspect)
}
func (Contracts) NotificationScope(q Query) string { return app.NotificationScope(q) }
