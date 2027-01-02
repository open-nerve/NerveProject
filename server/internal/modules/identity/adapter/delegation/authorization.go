package delegation

import (
	"errors"
	"io"
	"mime"
	"net/http"
	"net/url"
	"strings"
	"unicode/utf8"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/mcp"
)

func protocolError(w http.ResponseWriter, status int, code string) {
	protocolJSON(w, status, map[string]string{"error": code})
}

func Authorize(s *app.Delegations) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q, err := mcp.ParseForm(r.URL.RawQuery)
		if err != nil || len(r.URL.RawQuery) > 8192 || q.Has("client_secret") || q.Has("access_token") || q.Has("request_uri") || q.Has("request") {
			protocolError(w, 400, "invalid_request")
			return
		}
		client, err := s.Clients.Resolve(r.Context(), q.Get("client_id"), q.Get("redirect_uri"))
		if err != nil {
			if !errors.Is(err, app.ErrInvalidClient) {
				protocolError(w, 503, "temporarily_unavailable")
				return
			}
			protocolError(w, 400, "invalid_request")
			return
		}
		binding := mcp.Binding{ClientID: client.ID, RedirectURI: q.Get("redirect_uri"), Resource: s.Issuer + "/api/mcp"}
		request := app.AuthorizationRequest{Issuer: s.Issuer, ClientID: client.ID, ClientDigest: client.Digest, Redirect: binding.RedirectURI,
			Challenge: q.Get("code_challenge"), State: q.Get("state"), HasState: q.Has("state")}
		scope, ok := app.RequestScope(q.Get("scope"), client.Scopes)
		var failure string
		switch {
		case q.Get("response_type") != "code":
			failure = "unsupported_response_type"
		case binding.Resource != q.Get("resource"):
			failure = "invalid_target"
		case !binding.ValidAuthorization(q) || len(request.State) > 1024 || strings.ContainsAny(request.State, "\r\n\x00"):
			failure = "invalid_request"
		case !ok:
			failure = "invalid_scope"
		}
		if failure != "" {
			redirectTo(w, request.Callback("", failure))
			return
		}
		request.Scope = scope
		raw := app.NewLocator()
		if cookies := r.CookiesNamed(app.BrowserCookie); len(cookies) == 1 && app.ValidLocator(cookies[0].Value) {
			raw = cookies[0].Value
		}
		h, err := s.BeginInteraction(app.WithBrowser(r.Context(), raw), request)
		if err != nil {
			protocolError(w, 503, "temporarily_unavailable")
			return
		}
		http.SetCookie(w, &http.Cookie{Name: app.BrowserCookie, Value: raw, Path: "/", HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode, MaxAge: 2592000})
		redirectTo(w, s.Issuer+"/settings/connections/authorize#request="+h)
	})
}

func redirectTo(w http.ResponseWriter, target string) {
	w.Header().Set("Location", target)
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.WriteHeader(http.StatusSeeOther)
}

func clientForm(w http.ResponseWriter, r *http.Request, s *app.Delegations) (app.RegisteredClient, url.Values) {
	var empty app.RegisteredClient
	content, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || content != "application/x-www-form-urlencoded" || len(r.Header.Values("Content-Type")) != 1 || r.URL.RawQuery != "" {
		protocolError(w, 400, "invalid_request")
		return empty, nil
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 16384))
	if err != nil || !utf8.Valid(data) {
		protocolError(w, 400, "invalid_request")
		return empty, nil
	}
	q, err := mcp.ParseForm(string(data))
	if err != nil {
		protocolError(w, 400, "invalid_request")
		return empty, nil
	}
	id, method, secret, err := ClientCredentials(r, q)
	if err == nil {
		c, authErr := s.Clients.Authenticate(r.Context(), id, method, secret)
		if authErr == nil {
			q.Set("client_id", id)
			return c, q
		}
		if !errors.Is(authErr, app.ErrInvalidClient) {
			protocolError(w, 503, "temporarily_unavailable")
			return app.RegisteredClient{}, nil
		}
	}
	w.Header().Set("WWW-Authenticate", `Basic realm="client"`)
	protocolError(w, 401, "invalid_client")
	return empty, nil
}

func Token(s *app.Delegations) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, q := clientForm(w, r, s)
		if q == nil {
			return
		}
		req := app.ExchangeRequest{Client: c, Scope: q.Get("scope"), Resource: q.Get("resource")}
		if req.Resource != s.Issuer+"/api/mcp" {
			protocolError(w, 400, "invalid_target")
			return
		}
		switch q.Get("grant_type") {
		case "authorization_code":
			if q.Has("refresh_token") {
				protocolError(w, 400, "invalid_request")
				return
			}
			req.Kind, req.Value = "code", q.Get("code")
			req.Match = func(redirect, challenge string) bool {
				return (mcp.Binding{ClientID: c.ID, RedirectURI: redirect, Resource: req.Resource}).ValidExchange(q, challenge)
			}
		case "refresh_token":
			if q.Has("code") || q.Has("code_verifier") || q.Has("redirect_uri") {
				protocolError(w, 400, "invalid_request")
				return
			}
			req.Kind, req.Value = "refresh", q.Get("refresh_token")
		default:
			protocolError(w, 400, "unsupported_grant_type")
			return
		}
		pair, err := s.Exchange(r.Context(), req)
		switch {
		case errors.Is(err, app.ErrInvalidScope):
			protocolError(w, 400, "invalid_scope")
		case errors.Is(err, app.ErrInvalidGrant):
			protocolError(w, 400, "invalid_grant")
		case err != nil:
			protocolError(w, 503, "temporarily_unavailable")
		default:
			values := map[string]any{"access_token": pair.Access, "token_type": "Bearer", "scope": pair.Scope, "expires_in": pair.ExpiresIn}
			if pair.Refresh != "" {
				values["refresh_token"] = pair.Refresh
			}
			w.Header().Set("Pragma", "no-cache")
			protocolJSON(w, 200, values)
		}
	})
}

func Revoke(s *app.Delegations) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, q := clientForm(w, r, s)
		if q == nil {
			return
		}
		if q.Get("token") == "" {
			protocolError(w, 400, "invalid_request")
			return
		}
		if err := s.Revoke(r.Context(), c, q.Get("token")); err != nil {
			protocolError(w, 503, "temporarily_unavailable")
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusOK)
	})
}
