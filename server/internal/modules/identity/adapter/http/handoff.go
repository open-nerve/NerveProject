package httpadapter

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func handoffProgress(in []app.HandoffProgress) *[]gen.HandoffProgress {
	if len(in) == 0 {
		return nil
	}
	out := make([]gen.HandoffProgress, len(in))
	for i, p := range in {
		out[i] = gen.HandoffProgress{Kind: p.Kind, Batches: p.Batches, Marked: p.Marked, Finished: p.Finished, Remaining: p.Remaining}
	}
	return &out
}
func (h handler) HandoffApproval(ctx context.Context, req gen.HandoffApprovalRequestObject) (gen.HandoffApprovalResponseObject, error) {
	if err := h.session(ctx); err != nil {
		return nil, err
	}
	var input app.HandoffInput
	if f := req.Body.File; f != nil {
		input.File = &app.HandoffFile{Name: f.Name, Size: f.Size, ContentType: f.ContentType}
	}
	if complete := req.Body.Complete; complete != nil {
		if !*complete || input.File != nil {
			return nil, shared.Forbidden()
		}
		input.Complete = true
	}
	result, err := h.s.Connections.HandoffApproval(ctx, req.ApprovalID, req.Body.DecisionToken, input)
	if err != nil {
		return nil, err
	}
	out := gen.HandoffApproval200JSONResponse{Status: result.Status, Notifications: handoffProgress(result.Notifications)}
	if result.Secret != "" {
		out.Secret = &result.Secret
	}
	if len(result.Invitations) > 0 {
		rows := make([]gen.HandoffInvitation, len(result.Invitations))
		for i, row := range result.Invitations {
			rows[i] = gen.HandoffInvitation{ID: row.ID, Email: row.Email, Token: row.Token}
		}
		out.Invitations = &rows
	}
	if result.URL != "" {
		out.URL = &result.URL
		out.ExpiresAt = &result.ExpiresAt
	}
	if grant := result.Upload; grant != nil {
		headers := make([]gen.HandoffHeader, 0, len(grant.Headers))
		for _, header := range grant.Headers {
			headers = append(headers, gen.HandoffHeader{Name: header.Name, Value: header.Value})
		}
		out.Upload = &gen.HandoffUpload{Method: "PUT", URL: grant.URL, ExpiresAt: grant.ExpiresAt, Headers: headers}
	}
	return out, nil
}

func (h handler) PrepareDestination(ctx context.Context, req gen.PrepareDestinationRequestObject) (gen.PrepareDestinationResponseObject, error) {
	if err := h.session(ctx); err != nil {
		return nil, err
	}
	in := app.DestinationInput{Action: req.Body.Action, URL: req.Body.URL}
	if req.Body.Hook != nil {
		in.Hook = *req.Body.Hook
	}
	v, err := h.s.Connections.PrepareDestination(ctx, req.ConnectionID, req.Body.Version, req.Body.DecisionToken, in)
	if err != nil {
		return nil, err
	}
	return gen.PrepareDestination200JSONResponse{DestinationRef: v.Reference, Domain: v.Domain, ExpiresAt: v.ExpiresAt}, nil
}
