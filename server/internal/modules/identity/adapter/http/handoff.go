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
