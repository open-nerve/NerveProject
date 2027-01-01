package postgresadapter

import (
	"context"
	"slices"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

// The public module constructors always install the operation event writer.
// Repository-only tests exercise the storage contract without other modules.
func (s *Store) recordEvent(ctx context.Context, op app.OperationRecord, kind, event string, at time.Time, rc *app.StepReceipt) error {
	if s.Record == nil {
		return nil
	}
	e := app.OperationEvent{Grant: op.Binding.Grant, GrantVersion: op.Binding.Version,
		Actor: op.Binding.User, Connection: op.Binding.Connection, Operation: op.ID, CreatedAt: at, Kind: kind, Event: event, Tool: op.Tool, PlanDigest: op.PlanDigest}
	if rc != nil {
		e.Step = rc.Step + 1
		e.Affected = rc.Count
		e.Action = rc.Code
		e.ClaimAccepted = slices.Contains(rc.Fields, "invitation_claim_accepted")
	}
	return s.Record(ctx, e)
}
