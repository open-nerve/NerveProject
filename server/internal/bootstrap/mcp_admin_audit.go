package bootstrap

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

// Map only controlled facts. The audit store requires the caller's active
// transaction and refuses a standalone insert for a business receipt.
func operationAudit(ledger audit.Provided) mcp.RecordOperation {
	return func(ctx context.Context, e mcp.OperationEvent) error {
		return ledger.RecordOperation(ctx, audit.OperationEvent{
			Grant: e.Grant, GrantVersion: e.GrantVersion, ClaimAccepted: e.ClaimAccepted,
			Actor: e.Actor, Connection: e.Connection, Operation: e.Operation, CreatedAt: e.CreatedAt, Kind: e.Kind, Event: e.Event,
			Tool: e.Tool, Action: e.Action, PlanDigest: e.PlanDigest, Step: e.Step, Affected: e.Affected,
		})
	}
}
