package mcp

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

type ReferenceBox = app.ReferenceBox

func (Contracts) CanReview(r OperationRecord, box ReferenceBox, active map[uuid.UUID]Limit) bool {
	return app.CanReview(r, box, active)
}
func (Contracts) OperationSummary(r OperationRecord, box ReferenceBox) ([]string, error) {
	return app.OperationSummary(r, box)
}

type OperationEngine = app.OperationEngine
type OperationPlan = app.OperationPlan
type PlannedStep = app.PlannedStep

func (Contracts) PlanIssue(ctx context.Context, q Query, dir PeoplePort, details DetailPort, native NativePort) (OperationPlan, Answer, error) {
	return app.PlanIssue(ctx, q, dir, details, native)
}
