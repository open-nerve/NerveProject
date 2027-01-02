package delegation

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
)

type registrationFixture struct {
	saved   app.ClientRegistration
	failure error
}

func (f *registrationFixture) RegisterOAuthClient(_ context.Context, c app.ClientRegistration, _ time.Time) error {
	if f.failure != nil {
		return f.failure
	}
	f.saved = c
	return nil
}
func (f *registrationFixture) RegisteredOAuthClient(context.Context, string) (app.ClientRegistration, error) {
	return f.saved, nil
}

func TestDynamicClientRegistration(t *testing.T) {
	const origin = "https://nerve.example.com"
	const redirect = "https://app.example/cb"
	const input = `{"client_name":"Agent","redirect_uris":["https://app.example/cb"],"token_endpoint_auth_method":"none","grant_types":["authorization_code","refresh_token"],"scope":"nerve.read"}`
	r := httptest.NewRecorder()
	Discovery(origin, false, true).ServeHTTP(r, httptest.NewRequest("GET", "/.well-known/oauth-authorization-server", nil))
	var meta map[string]any
	if err := json.Unmarshal(r.Body.Bytes(), &meta); err != nil || meta["registration_endpoint"] != origin+"/api/oauth/register" || meta["client_id_metadata_document_supported"] != nil {
		t.Fatal("unexpected discovery policy")
	}
	store := &registrationFixture{}
	c, err := app.NewRegisteredClients(app.ClientPolicy{DCRRedirectURIs: []string{redirect}, Store: store, Now: time.Now})
	if err != nil {
		t.Fatal(err)
	}
	send := func(body string, code int) {
		req := httptest.NewRequest("POST", "/api/oauth/register", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		RegisterClient(c).ServeHTTP(w, req)
		if w.Code != code || w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("Location") != "" {
			t.Fatalf("registration got %d, want %d", w.Code, code)
		}
	}
	for _, bad := range []string{
		strings.Replace(input, "none", "client_secret_basic", 1),
		strings.Replace(input, "authorization_code", "password", 1),
		strings.Replace(input, redirect, redirect+"/", 1),
		strings.Replace(input, "{", `{"logo_uri":"https://other.example/logo",`, 1),
		strings.Replace(input, "{", `{"multiple":true,`, 1),
		strings.Replace(input, "{", `{"client_id":"test",`, 1),
		input + strings.Repeat(" ", 16<<10),
	} {
		send(bad, 400)
	}
	if store.saved.ID != "" {
		t.Fatal("invalid metadata reached persistence")
	}
	store.failure = context.DeadlineExceeded
	send(input, 503)
	store.failure = nil
	send(input, 201)
	if !strings.HasPrefix(store.saved.ID, "dcr-") || store.saved.SecretSHA256 != "" || store.saved.Native || store.saved.Multiple {
		t.Fatal("dynamic client escalated")
	}
	if _, err := c.Resolve(t.Context(), store.saved.ID, redirect); err != nil {
		t.Fatal(err)
	}
}

func TestClientFile(t *testing.T) {
	const good = `[{"client_id":"agent","client_name":"Agent","token_endpoint_auth_method":"none","redirect_uris":["https://app.example/cb"],"multiple":true}]`
	path := filepath.Join(t.TempDir(), "registered.json")
	if err := os.WriteFile(path, []byte(good), 0600); err != nil {
		t.Fatal(err)
	}
	cfg, err := LoadConfiguredClients(path)
	if err != nil || len(cfg) != 1 || !cfg[0].Multiple {
		t.Fatal("configuration not loaded")
	}
	if err := os.WriteFile(path, []byte(strings.Replace(good, "multiple", "client_secret", 1)), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := LoadConfiguredClients(path); err == nil {
		t.Fatal("unexpected private configuration accepted")
	}
}
