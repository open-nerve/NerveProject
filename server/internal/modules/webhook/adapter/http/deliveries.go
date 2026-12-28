package httpadapter

import (
	"context"

	"github.com/oapi-codegen/nullable"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
)

// PingWebhook serves POST /api/v0/webhooks/{webhook_id}/ping: 202 and the
// test delivery's id (M8 P2c spec §2.11).
func (h handler) PingWebhook(ctx context.Context, req gen.PingWebhookRequestObject) (gen.PingWebhookResponseObject, error) {
	id, err := h.uc.PingWebhook.Execute(ctx, req.WebhookID)
	if err != nil {
		return nil, err
	}
	return gen.PingWebhook202JSONResponse{DeliveryID: id}, nil
}

// ListWebhookDeliveries serves GET /api/v0/webhooks/{webhook_id}/deliveries:
// the page limit and cursor ask for, as given, of the rows rendered for the
// caller (M8 P2c spec §2.11); the next page's cursor, null on the last.
func (h handler) ListWebhookDeliveries(ctx context.Context, req gen.ListWebhookDeliveriesRequestObject) (gen.ListWebhookDeliveriesResponseObject, error) {
	page, err := h.uc.ListWebhookDeliveries.Execute(ctx, req.WebhookID, req.Params.Limit, req.Params.Cursor)
	if err != nil {
		return nil, err
	}
	out := gen.ListWebhookDeliveries200JSONResponse{Data: make([]gen.WebhookDelivery, len(page.Logs)), NextCursor: nullable.NewNullNullable[string]()}
	for i, l := range page.Logs {
		out.Data[i] = deliveryOf(l)
	}
	if page.NextCursor != "" {
		out.NextCursor = nullable.NewNullableWithValue(page.NextCursor)
	}
	return out, nil
}

// deliveryOf is the log row l as the API shows it (WebhookDelivery): its
// five request headers as they were sent, null when it is of a delivery given
// up, which says after how many tries; its status and the start of the
// receiver's body, or with neither its kind of error, the others null.
// Never its webhook or its owner, the list's and the caller.
func deliveryOf(l app.DeliveryLog) gen.WebhookDelivery {
	d := gen.WebhookDelivery{ID: l.ID, DeliveryID: l.DeliveryID, EventID: l.EventID, EventType: l.EventType, Attempt: l.Attempt,
		RequestURL: l.RequestURL, RequestHeaders: nullable.NewNullNullable[gen.WebhookDeliveryHeaders](),
		RequestBody: l.RequestBody, RequestTruncated: l.RequestTruncated, ResponseStatus: nullable.NewNullNullable[int](),
		ErrorKind: nullable.NewNullNullable[gen.WebhookDeliveryError](), GivenUpAfter: nullable.NewNullNullable[int](),
		ResponseBody: nullable.NewNullNullable[string](), DurationMs: l.DurationMS, CreatedAt: l.CreatedAt}
	if h := l.RequestHeaders; h != nil {
		d.RequestHeaders = nullable.NewNullableWithValue(gen.WebhookDeliveryHeaders{ContentType: h["Content-Type"], UserAgent: h["User-Agent"],
			XNerveEvent: h["X-Nerve-Event"], XNerveDelivery: h["X-Nerve-Delivery"], XNerveSignature: h["X-Nerve-Signature"]})
	}
	if l.GivenUpAfter != 0 {
		d.GivenUpAfter = nullable.NewNullableWithValue(l.GivenUpAfter)
	}
	if l.ResponseStatus != nil {
		d.ResponseStatus = nullable.NewNullableWithValue(*l.ResponseStatus)
	}
	if l.ResponseBody != nil {
		d.ResponseBody = nullable.NewNullableWithValue(*l.ResponseBody)
	}
	if l.ErrorKind != "" {
		d.ErrorKind = nullable.NewNullableWithValue(gen.WebhookDeliveryError(l.ErrorKind))
	}
	return d
}
