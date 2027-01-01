package postgresadapter

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

func (s *Store) BindApproval(ctx context.Context, user, id uuid.UUID, plan string, p app.OperationApproval, now time.Time) error {
	q, err := inTx(ctx)
	if err != nil {
		return err
	}
	if p.UserID != user || p.SessionID == uuid.Nil() || p.BrowserEpoch <= 0 || len(p.BrowserKey) != 64 || !p.ApprovedAt.IsZero() {
		return app.ErrOperationState
	}
	n, err := q.BindApproval(ctx, gen.BindApprovalParams{SessionID: p.SessionID, BrowserKey: p.BrowserKey, BrowserEpoch: p.BrowserEpoch, OwnerID: user, ID: id, PlanDigest: plan, Moment: now})
	return updated(n, err, app.ErrOperationState)
}

func (s *Store) RecordDecision(ctx context.Context, user, id uuid.UUID, plan string, a *app.OperationApproval, now time.Time) error {
	q, err := inTx(ctx)
	if err != nil {
		return err
	}
	op, err := s.Owned(ctx, user, id, true)
	if err != nil {
		return err
	}
	if !now.Before(op.ExpiresAt) {
		return app.ErrOperationExpired
	}
	old := op.Approval
	if op.Status != "approval_required" || op.PlanDigest != plan || old == nil || !old.ApprovedAt.IsZero() {
		return app.ErrOperationState
	}
	arg := gen.DecideApprovalParams{ID: id, OwnerID: user, PlanDigest: plan, Moment: now, Status: "failed"}
	if a != nil {
		if a.UserID != old.UserID || a.SessionID != old.SessionID || a.BrowserKey != old.BrowserKey || a.BrowserEpoch != old.BrowserEpoch ||
			a.ApprovedAt.Before(op.CreatedAt) || now.Before(a.ApprovedAt) || !now.Before(a.ExpiresAt) || a.ExpiresAt.After(op.ExpiresAt) ||
			op.HighRisk && a.ExpiresAt.After(a.ApprovedAt.Add(5*time.Minute)) {
			return app.ErrOperationState
		}
		arg.Status = "prepared"
		arg.ApprovedAt = &a.ApprovedAt
		arg.ApprovalExpiresAt = &a.ExpiresAt
	}
	n, err := q.DecideApproval(ctx, arg)
	if err := updated(n, err, app.ErrOperationState); err != nil {
		return err
	}
	event := "refused"
	if a != nil {
		event = "approved"
	}
	return s.recordEvent(ctx, op, "approval", event, now, nil)
}
