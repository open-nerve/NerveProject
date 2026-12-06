package httpadapter

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/http/gen"
)

// ListWebhooks serves GET /api/v0/workspaces/{slug}/webhooks.
func (h handler) ListWebhooks(ctx context.Context, req gen.ListWebhooksRequestObject) (gen.ListWebhooksResponseObject, error) {
	list, err := h.uc.ListWebhooks.Execute(ctx, req.Slug)
	if err != nil {
		return nil, err
	}
	return gen.ListWebhooks200JSONResponse(webhookList(list)), nil
}

// CreateWebhook serves POST /api/v0/workspaces/{slug}/webhooks: the body's
// URL goes to the use case as given, which checks it, and each field it
// leaves out as the contract's default (newWebhook). It answers the
// secret, this once.
func (h handler) CreateWebhook(ctx context.Context, req gen.CreateWebhookRequestObject) (gen.CreateWebhookResponseObject, error) {
	w, err := h.uc.CreateWebhook.Execute(ctx, req.Slug, newWebhook(*req.Body))
	if err != nil {
		return nil, err
	}
	return gen.CreateWebhook201JSONResponse(withSecretOf(w)), nil
}

// GetWebhook serves GET /api/v0/webhooks/{webhook_id}.
func (h handler) GetWebhook(ctx context.Context, req gen.GetWebhookRequestObject) (gen.GetWebhookResponseObject, error) {
	w, err := h.uc.GetWebhook.Execute(ctx, req.WebhookID)
	if err != nil {
		return nil, err
	}
	return gen.GetWebhook200JSONResponse(webhookOf(w)), nil
}

// UpdateWebhook serves PATCH /api/v0/webhooks/{webhook_id}: the fields the
// body gives go to the use case, its URL as given, those it leaves out nil
// (patchOf).
func (h handler) UpdateWebhook(ctx context.Context, req gen.UpdateWebhookRequestObject) (gen.UpdateWebhookResponseObject, error) {
	w, err := h.uc.UpdateWebhook.Execute(ctx, req.WebhookID, patchOf(*req.Body))
	if err != nil {
		return nil, err
	}
	return gen.UpdateWebhook200JSONResponse(webhookOf(w)), nil
}

// DeleteWebhook serves DELETE /api/v0/webhooks/{webhook_id}.
func (h handler) DeleteWebhook(ctx context.Context, req gen.DeleteWebhookRequestObject) (gen.DeleteWebhookResponseObject, error) {
	if err := h.uc.DeleteWebhook.Execute(ctx, req.WebhookID); err != nil {
		return nil, err
	}
	return gen.DeleteWebhook204Response{}, nil
}

// RegenerateWebhookSecret serves POST
// /api/v0/webhooks/{webhook_id}/regenerate-secret. It answers the new
// secret, this once.
func (h handler) RegenerateWebhookSecret(ctx context.Context, req gen.RegenerateWebhookSecretRequestObject) (gen.RegenerateWebhookSecretResponseObject, error) {
	w, err := h.uc.RegenerateWebhookSecret.Execute(ctx, req.WebhookID)
	if err != nil {
		return nil, err
	}
	return gen.RegenerateWebhookSecret200JSONResponse(withSecretOf(w)), nil
}
