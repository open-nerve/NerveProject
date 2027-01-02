package delegation

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/outbound"
)

type lookupFailure struct {
	app.ClientStore
	app.DelegationStore
	cause error
}

func (f lookupFailure) RegisteredOAuthClient(context.Context, string) (app.ClientRegistration, error) {
	return app.ClientRegistration{}, f.cause
}

func (f lookupFailure) GetCredential(context.Context, []byte) (app.DelegatedCredential, error) {
	return app.DelegatedCredential{}, f.cause
}

func TestOAuthAvailabilityErrorsNeverChallengeOrDisclose(t *testing.T) {
	const redirect = "https://agent.example/cb"
	const issuer = "https://nerve.example"
	const private = "internal database detail"
	for _, cause := range []error{app.ErrNotFound, context.DeadlineExceeded, errors.New(private)} {
		fail := lookupFailure{cause: cause}
		c, err := app.NewRegisteredClients(app.ClientPolicy{
			Configured:      []app.ClientRegistration{{ID: "agent", Name: "Test", Method: "none", RedirectURIs: []string{redirect}}},
			DCRRedirectURIs: []string{redirect}, Store: fail, Now: time.Now,
		})
		if err != nil {
			t.Fatal(err)
		}
		s := &app.Delegations{Enabled: true, Clients: c, Store: fail, Issuer: issuer}
		for _, tc := range []struct {
			name      string
			h         http.Handler
			id        string
			badStatus int
			badCode   string
		}{
			{"authorize", Authorize(s), "dcr-test", 400, "invalid_request"},
			{"token", Token(s), "dcr-test", 401, "invalid_client"},
			{"revoke", Revoke(s), "dcr-test", 401, "invalid_client"},
			{"token", Token(s), "agent", 400, "invalid_grant"},
		} {
			form := url.Values{"client_id": {tc.id}, "redirect_uri": {redirect}}
			r := httptest.NewRequest(http.MethodGet, "/api/oauth/authorize?"+form.Encode(), nil)
			if tc.name != "authorize" {
				form.Del("redirect_uri")
				form.Set("grant_type", "refresh_token")
				form.Set("refresh_token", app.NewLocator())
				form.Set("resource", issuer+"/api/mcp")
				r = httptest.NewRequest(http.MethodPost, "/api/oauth/"+tc.name, strings.NewReader(form.Encode()))
				r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
			}
			w := httptest.NewRecorder()
			tc.h.ServeHTTP(w, r)
			status, code := 503, "temporarily_unavailable"
			if cause == app.ErrNotFound {
				status, code = tc.badStatus, tc.badCode
			}
			if w.Code != status || w.Body.String() != `{"error":"`+code+`"}` || w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("Location") != "" || (w.Header().Get("WWW-Authenticate") != "") != (status == 401) {
				t.Errorf("%s %s %v: response %d %v %s", tc.name, tc.id, cause, w.Code, w.Header(), w.Body)
			}
		}
	}
}

type failedDocument struct{ cause error }

func (d failedDocument) GetNoRedirect(context.Context, string, outbound.Limits) (outbound.Response, error) {
	return outbound.Response{}, d.cause
}

func TestOAuthMetadataAvailability(t *testing.T) {
	for _, tc := range []struct {
		source  documentSource
		invalid bool
	}{
		{stubMetadata{outbound.Response{StatusCode: 503}}, false},
		{stubMetadata{outbound.Response{StatusCode: 429}}, false},
		{failedDocument{outbound.ErrTimeout}, false},
		{failedDocument{outbound.ErrUnreachable}, false},
		{failedDocument{outbound.ErrBlocked}, true},
		{failedDocument{outbound.ErrTooLarge}, true},
		{stubMetadata{outbound.Response{StatusCode: 404}}, true},
		{stubMetadata{outbound.Response{StatusCode: 200, ContentType: "text/html"}}, true},
	} {
		registry, err := app.NewRegisteredClients(app.ClientPolicy{LoadDocument: DocumentLoader(tc.source), Now: time.Now})
		if err != nil {
			t.Fatal(err)
		}
		_, err = registry.Authenticate(t.Context(), "https://agent.example/client.json", "none", "")
		if err == nil || errors.Is(err, app.ErrInvalidClient) != tc.invalid {
			t.Errorf("metadata %+v produced %v", tc.source, err)
		}
	}
}
