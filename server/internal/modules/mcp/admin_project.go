package mcp

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

type ProjectPayload = app.ProjectPayload
type ProjectCheck = app.ProjectCheck
type ProjectAdminPort = app.ProjectAdminPort

func (Contracts) PlanProjectAdmin(ctx context.Context, q Query, p ProjectAdminPort) (OperationPlan, Answer, error) {
	return app.PlanProjectAdmin(ctx, q, p)
}
