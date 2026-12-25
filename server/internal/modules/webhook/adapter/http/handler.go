// Package httpadapter serves the webhook module's API: it implements the
// strict server that oapi-codegen generates from api/modules/webhook.yaml
// into the gen package, and translates between the generated types and the
// use cases.
package httpadapter

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

// ListWebhooksUseCase is app.ListWebhooks.
type ListWebhooksUseCase interface {
	Execute(ctx context.Context, slug string) ([]app.View, error)
}

// GetWebhookUseCase is app.GetWebhook.
type GetWebhookUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) (app.View, error)
}

// CreateWebhookUseCase is app.CreateWebhook.
type CreateWebhookUseCase interface {
	Execute(ctx context.Context, slug string, n app.NewWebhook) (app.WithSecret, error)
}

// UpdateWebhookUseCase is app.UpdateWebhook.
type UpdateWebhookUseCase interface {
	Execute(ctx context.Context, id uuid.UUID, p domain.Patch) (app.View, error)
}

// DeleteWebhookUseCase is app.DeleteWebhook.
type DeleteWebhookUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) error
}

// RegenerateWebhookSecretUseCase is app.RegenerateWebhookSecret.
type RegenerateWebhookSecretUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) (app.WithSecret, error)
}

// PingWebhookUseCase is app.Ping.
type PingWebhookUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) (uuid.UUID, error)
}

// ListWebhookDeliveriesUseCase is app.ListDeliveries.
type ListWebhookDeliveriesUseCase interface {
	Execute(ctx context.Context, id uuid.UUID, limit *int, cursor *string) (app.DeliveryPage, error)
}

// UseCases are the use cases behind the module's eight operations.
type UseCases struct {
	ListWebhooks            ListWebhooksUseCase
	GetWebhook              GetWebhookUseCase
	CreateWebhook           CreateWebhookUseCase
	UpdateWebhook           UpdateWebhookUseCase
	DeleteWebhook           DeleteWebhookUseCase
	RegenerateWebhookSecret RegenerateWebhookSecretUseCase
	PingWebhook             PingWebhookUseCase
	ListWebhookDeliveries   ListWebhookDeliveriesUseCase
}

// Register mounts the module's routes on router behind api's per-route
// middlewares; api.Errors answers binding, decoding and handler errors.
// Every operation needs a token.
func Register(router *httpserver.Router, api *httpserver.API, uc UseCases) {
	strict := gen.NewStrictHandlerWithOptions(handler{uc: uc}, nil, gen.StrictHTTPServerOptions{
		RequestErrorHandlerFunc:  api.Errors.BodyError,
		ResponseErrorHandlerFunc: api.Errors.Write,
	})
	var middlewares []gen.MiddlewareFunc
	for _, m := range api.Middlewares(gen.BodyShapes()) {
		middlewares = append(middlewares, m)
	}
	gen.HandlerWithOptions(strict, gen.StdHTTPServerOptions{
		BaseRouter:       api.Operations(router, gen.ParamShapes()),
		Middlewares:      middlewares,
		ErrorHandlerFunc: api.Errors.BadRequest,
	})
}

// handler implements gen.StrictServerInterface.
type handler struct {
	uc UseCases
}
