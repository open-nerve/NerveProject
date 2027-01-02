package mcp

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

type OperationScope = app.OperationScope

type ReferenceBox = app.ReferenceBox

func (Contracts) CanReview(r OperationRecord, box ReferenceBox, active OperationScope) bool {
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

func (Contracts) PersonalStep(q Query, s NativeStep, impact NativeImpact, key, summary string, extra ...uuid.UUID) (PlannedStep, error) {
	return app.PersonalStep(q, s, impact, key, summary, extra...)
}

func (Contracts) AdminStep(q Query, s NativeStep, i NativeImpact, key, summary string) (PlannedStep, error) {
	return app.AdminStep(q, s, i, key, summary)
}
