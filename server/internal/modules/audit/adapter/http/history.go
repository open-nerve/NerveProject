package httpadapter

import (
	"context"
	"net/http"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/audit/app"
)

type HistoryUseCase interface {
	Execute(context.Context, app.HistoryFilter) (app.HistoryPage, error)
}

func historyHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/v0/me/connection-history" {
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("Referrer-Policy", "no-referrer")
		}
		next.ServeHTTP(w, r)
	})
}

func historyID(id uuid.UUID) nullable.Nullable[uuid.UUID] {
	if id == uuid.Nil() {
		return nullable.NewNullNullable[uuid.UUID]()
	}
	return nullable.NewNullableWithValue(id)
}

func (h handler) ListConnectionHistory(ctx context.Context, req gen.ListConnectionHistoryRequestObject) (gen.ListConnectionHistoryResponseObject, error) {
	p := req.Params
	page, err := h.history.Execute(ctx, app.HistoryFilter{Connection: p.ConnectionID, Request: p.RequestID, Since: p.Since, Until: p.Until, Limit: p.Limit, Cursor: p.Cursor})
	if err != nil {
		return nil, err
	}
	out := gen.ListConnectionHistory200JSONResponse{Data: make([]gen.ConnectionEvent, len(page.Events)), NextCursor: nullable.NewNullNullable[string](), RetentionStartsAt: page.RetainedSince}
	if page.Next != "" {
		out.NextCursor = nullable.NewNullableWithValue(page.Next)
	}
	for i, e := range page.Events {
		out.Data[i] = gen.ConnectionEvent{ID: e.ID, ConnectionID: historyID(e.Connection), RequestID: historyID(e.Request), OperationID: historyID(e.Operation),
			Kind: gen.ConnectionEventKind(e.Kind), Event: e.Event, CreatedAt: e.CreatedAt, Tool: e.Tool, Action: e.Action, Step: e.Step, Affected: e.Affected}
	}
	return out, nil
}
