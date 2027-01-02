package mcp

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

type IntakeItem = app.IntakeItem
type IntakePort = app.IntakePort

func (Contracts) PlanIntake(ctx context.Context, q Query, dir PeoplePort, details DetailPort, port IntakePort) (OperationPlan, Answer, error) {
	return app.PlanIntake(ctx, q, dir, details, port)
}

type OwnDraft = app.OwnDraft
