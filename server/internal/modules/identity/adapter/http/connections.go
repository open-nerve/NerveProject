package httpadapter

import (
	"context"
	"net/http"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type ConnectionManager interface {
	PrepareDestination(context.Context, uuid.UUID, int64, string, app.DestinationInput) (app.DestinationView, error)
	HandoffApproval(context.Context, uuid.UUID, string, app.HandoffInput) (app.HandoffResult, error)
	Approvals(context.Context) ([]app.ApprovalRecord, error)
	PresentApproval(context.Context, uuid.UUID) (app.ApprovalRecord, string, error)
	VerifyApproval(context.Context, uuid.UUID, string, string) (string, error)
	DecideApproval(context.Context, uuid.UUID, string, bool, string) error
	Present(ctx context.Context, handle string) (app.ConsentView, error)
	VerifyChoice(ctx context.Context, handle, csrf, password string, c app.ConsentChoice) (string, error)
	Decide(ctx context.Context, handle, csrf string, approve bool, c *app.ConsentChoice, proof string) (string, error)
	Connections(ctx context.Context) ([]app.ConnectionSummary, error)
	Connection(ctx context.Context, id uuid.UUID) (app.ConnectionSummary, string, error)
	Disconnect(ctx context.Context, id uuid.UUID, version int64, csrf string) error
}

type invalidOrigin struct{}

// Attach only a host-bound random locator. The authenticated session is
// mandatory separately and is rechecked inside each decision transaction.
func (h handler) browser(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path := r.URL.Path
		management := strings.HasPrefix(path, "/api/v0/me/connections") || strings.HasPrefix(path, "/api/v0/me/consents") || strings.HasPrefix(path, "/api/v0/me/approvals")
		login := path == "/api/v0/auth/login" || path == "/api/v0/auth/register"
		if !management && !login {
			next.ServeHTTP(w, r)
			return
		}
		if management {
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("Referrer-Policy", "no-referrer")
			issuer := h.s.Issuer
			if issuer == "" {
				issuer = "https://" + r.Host
			}
			if r.Method != http.MethodGet && (len(r.Header.Values("Origin")) != 1 || r.Header.Get("Origin") != issuer) {
				r = r.WithContext(context.WithValue(r.Context(), invalidOrigin{}, true))
			}
		}
		var raw string
		if cookies := r.CookiesNamed(app.BrowserCookie); len(cookies) == 1 && app.ValidLocator(cookies[0].Value) {
			raw = cookies[0].Value
		}
		connectionReview := strings.HasPrefix(path, "/api/v0/me/connections/") && r.Method == http.MethodGet
		approvalReview := path == "/api/v0/me/approvals" && r.Method == http.MethodPost && r.Context().Value(invalidOrigin{}) == nil
		if raw == "" && (connectionReview || approvalReview) {
			raw = app.NewLocator()
			http.SetCookie(w, &http.Cookie{Name: app.BrowserCookie, Value: raw, Path: "/", HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode, MaxAge: int((30 * 24 * time.Hour).Seconds())})
		}
		if raw != "" {
			r = r.WithContext(app.WithBrowser(r.Context(), raw))
		}
		next.ServeHTTP(w, r)
	})
}

func (h handler) session(ctx context.Context) error {
	a, err := shared.RequireActor(ctx)
	if err != nil {
		return err
	}
	if h.s.Connections == nil || a.GrantID != uuid.Nil() || ctx.Value(invalidOrigin{}) != nil || a.SessionID == uuid.Nil() || a.APITokenID != uuid.Nil() {
		return shared.Forbidden()
	}
	return nil
}

func actions(keys []string) []string {
	out := []string{}
	for _, key := range keys {
		if !strings.ContainsAny(key, ":@") {
			out = append(out, key)
		}
	}
	return out
}

func workspace(v app.ConsentWorkspace) gen.ConsentWorkspace {
	out := gen.ConsentWorkspace{ID: v.ID, Name: v.Name, Slug: v.Slug, Rights: actions(v.Rights), Projects: []gen.ConsentProject{}}
	for _, p := range v.Projects {
		out.Projects = append(out.Projects, gen.ConsentProject{ID: p.ID, Name: p.Name, Identifier: p.Identifier, OwnOnly: p.OwnOnly, Rights: actions(p.Rights)})
	}
	return out
}

func summary(c app.ConnectionSummary) gen.ConnectionSummary {
	result := gen.ConnectionSummary{ID: c.ID, Version: c.Version, Name: c.Name, Application: c.Application, ClientID: c.ClientID,
		CreatedAt: c.CreatedAt, ExpiresAt: c.ExpiresAt, LastUsedAt: c.LastUsedAt, WorkspaceID: c.WorkspaceID,
		Projects: c.Projects, Rights: c.Rights, AllProjects: c.AllProjects, FutureRead: c.FutureRead, Persistent: c.Persistent}
	result.Tools = []gen.ConnectionTool{}
	for _, t := range c.Tools {
		result.Tools = append(result.Tools, gen.ConnectionTool{Name: t.Name, Description: t.Description, Actions: t.Actions})
	}
	if c.UnavailableReason != "" {
		reason := gen.ConnectionSummaryUnavailableReason(c.UnavailableReason)
		result.UnavailableReason = &reason
	}
	if c.Effective != nil {
		current := workspace(*c.Effective)
		result.Effective = &current
	}
	return result
}
func summaries(items []app.ConnectionSummary) []gen.ConnectionSummary {
	out := make([]gen.ConnectionSummary, len(items))
	for i, c := range items {
		out[i] = summary(c)
	}
	return out
}
func (h handler) PresentConsent(ctx context.Context, req gen.PresentConsentRequestObject) (gen.PresentConsentResponseObject, error) {
	if err := h.session(ctx); err != nil {
		return nil, err
	}
	v, err := h.s.Connections.Present(ctx, req.Body.Handle)
	if err != nil {
		return nil, err
	}
	dest := gen.PresentConsent200JSONResponse{Application: v.Application, ClientID: v.ClientID, DecisionToken: v.Csrf, Existing: summaries(v.Existing),
		ExpiresAt: v.ExpiresAt, Multiple: v.Multiple, Origin: v.Origin, Resource: v.Resource,
		Scope: v.Scope, Snapshot: v.Snapshot, Verified: v.Verified, Rights: []gen.ConsentRight{}, Targets: []gen.ConsentWorkspace{}}
	for _, r := range v.Rights {
		dest.Rights = append(dest.Rights, gen.ConsentRight(r))
	}
	for _, w := range v.Targets {
		dest.Targets = append(dest.Targets, workspace(w))
	}
	return dest, nil
}

func (h handler) VerifyConsent(ctx context.Context, req gen.VerifyConsentRequestObject) (gen.VerifyConsentResponseObject, error) {
	if err := h.session(ctx); err != nil {
		return nil, err
	}
	if err := h.limitPassword(ctx); err != nil {
		return nil, err
	}
	v := req.Body
	proof, err := h.s.Connections.VerifyChoice(ctx, v.Handle, v.DecisionToken, v.Password, app.ConsentChoice(v.Choice))
	if err != nil {
		return nil, err
	}
	return gen.VerifyConsent200JSONResponse{Proof: proof}, nil
}

func (h handler) DecideConsent(ctx context.Context, req gen.DecideConsentRequestObject) (gen.DecideConsentResponseObject, error) {
	if err := h.session(ctx); err != nil {
		return nil, err
	}
	v := req.Body
	var proof string
	if v.Proof != nil {
		proof = *v.Proof
	}
	redirect, err := h.s.Connections.Decide(ctx, v.Handle, v.DecisionToken, v.Allow, (*app.ConsentChoice)(v.Choice), proof)
	if err != nil {
		return nil, err
	}
	return gen.DecideConsent200JSONResponse{Redirect: redirect}, nil
}

func (h handler) ListConnections(ctx context.Context, _ gen.ListConnectionsRequestObject) (gen.ListConnectionsResponseObject, error) {
	if err := h.session(ctx); err != nil {
		return nil, err
	}
	rows, err := h.s.Connections.Connections(ctx)
	if err != nil {
		return nil, err
	}
	return gen.ListConnections200JSONResponse{Items: summaries(rows)}, nil
}

func (h handler) GetConnection(ctx context.Context, req gen.GetConnectionRequestObject) (gen.GetConnectionResponseObject, error) {
	if err := h.session(ctx); err != nil {
		return nil, err
	}
	item, csrf, err := h.s.Connections.Connection(ctx, req.ConnectionID)
	if err != nil {
		return nil, err
	}
	return gen.GetConnection200JSONResponse{Connection: summary(item), DecisionToken: csrf}, nil
}

func (h handler) DisconnectConnection(ctx context.Context, req gen.DisconnectConnectionRequestObject) (gen.DisconnectConnectionResponseObject, error) {
	if err := h.session(ctx); err != nil {
		return nil, err
	}
	if err := h.s.Connections.Disconnect(ctx, req.ConnectionID, req.Body.Version, req.Body.DecisionToken); err != nil {
		return nil, err
	}
	return gen.DisconnectConnection204Response{}, nil
}
