// Package httpadapter is the audit module's HTTP adapter. It serves the
// module's API, implementing the strict server that oapi-codegen generates
// from api/modules/audit.yaml into the gen package and translating between
// the generated types and the use cases; and it takes the platform's calls
// for the call log (recorder.go).
package httpadapter

import (
	"context"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/audit/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

// ListCallsUseCase is app.ListCalls.
type ListCallsUseCase interface {
	Execute(ctx context.Context, tokenID *uuid.UUID, limit *int, cursor *string) (app.CallPage, error)
}

// Register mounts the module's route on router behind api's per-route
// middlewares. Both routes are authenticated. History also requires a session.
func Register(router *httpserver.Router, api *httpserver.API, list ListCallsUseCase, history HistoryUseCase) {
	strict := gen.NewStrictHandlerWithOptions(handler{list: list, history: history}, nil, gen.StrictHTTPServerOptions{
		RequestErrorHandlerFunc:  api.Errors.BodyError,
		ResponseErrorHandlerFunc: api.Errors.Write,
	})
	middlewares := []gen.MiddlewareFunc{historyHeaders}
	for _, m := range api.Middlewares(gen.BodyShapes()) {
		middlewares = append(middlewares, m)
	}
	gen.HandlerWithOptions(strict, gen.StdHTTPServerOptions{
		BaseRouter:       api.Operations(router, gen.ParamShapes()),
		Middlewares:      middlewares,
		ErrorHandlerFunc: api.Errors.BadRequest,
	})
}

// handler implements gen.StrictServerInterface: it only translates between
// the generated types and the use case.
type handler struct {
	list    ListCallsUseCase
	history HistoryUseCase
}

// ListAPICalls serves GET /api/v0/me/api-calls: the page of the caller's
// calls that the token filter, the limit and the cursor ask for, each as
// given (M8 P3a spec §2.7); the next page's cursor, null on the last.
func (h handler) ListAPICalls(ctx context.Context, req gen.ListAPICallsRequestObject) (gen.ListAPICallsResponseObject, error) {
	page, err := h.list.Execute(ctx, req.Params.APITokenID, req.Params.Limit, req.Params.Cursor)
	if err != nil {
		return nil, err
	}
	out := gen.ListAPICalls200JSONResponse{Data: make([]gen.APICall, len(page.Calls)), NextCursor: nullable.NewNullNullable[string]()}
	for i, c := range page.Calls {
		out.Data[i] = callOf(c)
	}
	if page.NextCursor != "" {
		out.NextCursor = nullable.NewNullableWithValue(page.NextCursor)
	}
	return out, nil
}

// callOf is the row c as the API shows it (ApiCall): its token's id null for
// a session's, its client's address null when it was not known. Never its
// actor, the caller.
func callOf(c domain.Call) gen.APICall {
	out := gen.APICall{ID: c.ID, Method: gen.APICallMethod(c.Method), Route: c.Route, Path: c.Path, Status: c.Status, DurationMs: c.DurationMS,
		CredentialKind: gen.APICallCredentialKind(c.Kind), APITokenID: nullable.NewNullNullable[uuid.UUID](), IP: nullable.NewNullNullable[string](),
		UserAgent: c.UserAgent, RequestID: c.RequestID, CreatedAt: c.CreatedAt}
	if c.APITokenID != uuid.Nil() {
		out.APITokenID = nullable.NewNullableWithValue(c.APITokenID)
	}
	if c.IP.IsValid() {
		out.IP = nullable.NewNullableWithValue(c.IP.String())
	}
	return out
}
