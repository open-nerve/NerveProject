package httpadapter

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
)

func approval(row app.ApprovalRecord) gen.Approval {
	item := gen.Approval{ID: row.ID, ConnectionID: row.ConnectionID, Application: row.Application, Connection: row.Connection, Workspace: row.Workspace,
		Tool: row.Tool, HighRisk: row.HighRisk, Status: row.Status, CreatedAt: row.CreatedAt, ExpiresAt: row.ExpiresAt,
		Steps: row.Steps, Completed: row.Completed, Changes: append([]string{}, row.Changes...), Notifications: handoffProgress(row.Notifications)}
	if row.Handoff != "" {
		item.Handoff = &row.Handoff
	}
	return item
}
func (h handler) ListApprovals(ctx context.Context, _ gen.ListApprovalsRequestObject) (gen.ListApprovalsResponseObject, error) {
	if err := h.session(ctx); err != nil {
		return nil, err
	}
	rows, err := h.s.Connections.Approvals(ctx)
	if err != nil {
		return nil, err
	}
	items := make([]gen.Approval, len(rows))
	for i, row := range rows {
		items[i] = approval(row)
	}
	return gen.ListApprovals200JSONResponse{Items: items}, nil
}
func (h handler) PresentApproval(ctx context.Context, req gen.PresentApprovalRequestObject) (gen.PresentApprovalResponseObject, error) {
	if err := h.session(ctx); err != nil {
		return nil, err
	}
	row, token, err := h.s.Connections.PresentApproval(ctx, req.Body.ApprovalID)
	if err != nil {
		return nil, err
	}
	return gen.PresentApproval200JSONResponse{Approval: approval(row), DecisionToken: &token}, nil
}
func (h handler) VerifyApproval(ctx context.Context, req gen.VerifyApprovalRequestObject) (gen.VerifyApprovalResponseObject, error) {
	if err := h.session(ctx); err != nil {
		return nil, err
	}
	if err := h.limitPassword(ctx); err != nil {
		return nil, err
	}
	proof, err := h.s.Connections.VerifyApproval(ctx, req.ApprovalID, req.Body.DecisionToken, req.Body.Password)
	if err != nil {
		return nil, err
	}
	return gen.VerifyApproval200JSONResponse{Proof: proof}, nil
}
func (h handler) DecideApproval(ctx context.Context, req gen.DecideApprovalRequestObject) (gen.DecideApprovalResponseObject, error) {
	if err := h.session(ctx); err != nil {
		return nil, err
	}
	var proof string
	if req.Body.Proof != nil {
		proof = *req.Body.Proof
	}
	if err := h.s.Connections.DecideApproval(ctx, req.ApprovalID, req.Body.DecisionToken, req.Body.Allow, proof); err != nil {
		return nil, err
	}
	return gen.DecideApproval204Response{}, nil
}
