package bootstrap

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
)

const testPublicURL = "https://nerve.example.com"

func protocolFixture(t *testing.T, settings config.MCPConfig) *httpserver.Router {
	t.Helper()
	cfg := config.Config{MCP: settings, Server: config.ServerConfig{RequestTimeout: 15 * time.Second, MaxBodyBytes: 1 << 20}, RateLimit: config.RateLimitConfig{
		IPv6PrefixLen: 64, AuthFailure: roomy, Anonymous: config.BucketConfig{PerMinute: 200, Burst: 30}, RegisterIP: config.BucketConfig{PerMinute: 5, Burst: 3},
	}}
	c := composition{base: base{cfg: cfg, logger: slog.New(slog.NewTextHandler(io.Discard, nil)), limiter: ratelimit.New(time.Now)}}
	r := httpserver.NewRouter(c.logger)
	clients, err := identity.NewClients(settings, nil, time.Now)
	if err != nil {
		t.Fatal(err)
	}
	handler := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(204) })
	mountOAuth(r, c, clients, handler, handler, handler, handler)
	r.Handle("/", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		w.WriteHeader(200)
	}))
	return r
}

func protocolRequest(t *testing.T, h http.Handler, method, path string, status int, header ...string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, testPublicURL+path, nil)
	for len(header) > 0 {
		if header[0] == "Host" {
			req.Host = header[1]
		} else {
			req.Header.Add(header[0], header[1])
		}
		header = header[2:]
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != status || strings.Contains(rec.Header().Get("Content-Type"), "html") || rec.Header().Get("Location") != "" {
		t.Fatalf("%s %s got %d, want %d, no HTML or redirect", method, path, rec.Code, status)
	}
	return rec
}

func TestProtocolDiscovery(t *testing.T) {
	t.Parallel()
	const prm = "/.well-known/oauth-protected-resource"
	const as = "/.well-known/oauth-authorization-server"
	cfg := config.MCPConfig{Enabled: true, PublicURL: testPublicURL, CIMD: true, TrustedOrigins: []string{"https://partner.example"}}
	h := protocolFixture(t, cfg)
	r := protocolRequest(t, h, "POST", "/api/mcp", 401, "X-Forwarded-Host", "untrusted.example")
	if r.Header().Get("WWW-Authenticate") != `Bearer resource_metadata="https://nerve.example.com/.well-known/oauth-protected-resource/api/mcp", scope="nerve.delegate"` {
		t.Fatal("incorrect discovery challenge")
	}
	protocolRequest(t, h, "POST", "/api/mcp", 401, "Authorization", "Basic abc")
	protocolRequest(t, h, "POST", "/api/mcp", 401, "Authorization", "Bearer a", "Authorization", "Bearer b")
	protocolRequest(t, h, "POST", "/api/mcp", 204, "Authorization", "Bearer token")
	protocolRequest(t, h, "POST", "/api/mcp", 403, "Host", "untrusted.example")
	protocolRequest(t, h, "POST", "/api/mcp", 403, "Origin", "https://other.example")
	protocolRequest(t, h, "OPTIONS", "/api/mcp", 403, "Origin", "null")
	r = protocolRequest(t, h, "OPTIONS", "/api/mcp", 204, "Origin", "https://partner.example", "Access-Control-Request-Method", "POST")
	if r.Header().Get("Access-Control-Allow-Origin") != "https://partner.example" {
		t.Fatal("CORS origin missing")
	}
	protocolRequest(t, h, "GET", "/api/mcp", 405)
	protocolRequest(t, h, "GET", "/api/mcp/", 404)
	protocolRequest(t, h, "POST", "/api/oauth/token/", 404)
	protocolRequest(t, h, "GET", "/api/oauth/token", 405)
	protocolRequest(t, h, "POST", "/api/oauth/register", 404)
	protocolRequest(t, h, "POST", prm, 405)
	protocolRequest(t, h, "GET", prm+"/", 404)
	protocolRequest(t, h, "GET", "/.well-known/../x", 404)
	protocolRequest(t, h, "GET", "/api/oauth//authorize", 404)
	root := protocolRequest(t, h, "GET", prm, 200)
	scoped := protocolRequest(t, h, "GET", prm+"/api/mcp", 200)
	if root.Body.String() != scoped.Body.String() && !sameMetadata(root, scoped) {
		t.Fatal("inconsistent metadata endpoints")
	}
	var data map[string]any
	if err := json.Unmarshal(root.Body.Bytes(), &data); err != nil || data["resource"] != testPublicURL+"/api/mcp" || !reflect.DeepEqual(data["authorization_servers"], []any{testPublicURL}) {
		t.Fatal("wrong resource")
	}
	r = protocolRequest(t, h, "GET", as, 200)
	data = nil
	if err := json.Unmarshal(r.Body.Bytes(), &data); err != nil || data["issuer"] != testPublicURL || data["registration_endpoint"] != nil || data["client_id_metadata_document_supported"] != true ||
		!reflect.DeepEqual(data["code_challenge_methods_supported"], []any{"S256"}) || data["authorization_response_iss_parameter_supported"] != true {
		t.Fatal("incorrect AS metadata")
	}
	off := protocolFixture(t, config.MCPConfig{ClientsFile: "not-readable"})
	for _, p := range []string{as, prm, prm + "/api/mcp", "/api/mcp", "/api/oauth/authorize", "/api/oauth/token", "/api/oauth/register", "/api/oauth/revoke"} {
		protocolRequest(t, off, "GET", p, 404)
	}
}
func sameMetadata(a, b *httptest.ResponseRecorder) bool {
	var x, y map[string]any
	return json.Unmarshal(a.Body.Bytes(), &x) == nil && json.Unmarshal(b.Body.Bytes(), &y) == nil && reflect.DeepEqual(x, y)
}

func TestProtocolRevocationWhenDisabled(t *testing.T) {
	t.Parallel()
	cfg := config.MCPConfig{PublicURL: testPublicURL, ClientsFile: filepath.Join(t.TempDir(), "registered.json")}
	registry, err := identity.NewClients(cfg, nil, time.Now)
	if err != nil {
		t.Fatal("disabled startup attempted to load client credentials")
	}
	const registration = `[{"client_id":"agent","client_name":"Test Agent","redirect_uris":["https://app.example/callback"],"token_endpoint_auth_method":"none"}]`
	if err := os.WriteFile(cfg.ClientsFile, []byte(registration), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := registry.Resolve(t.Context(), "agent", "https://app.example/callback"); err == nil {
		t.Fatal("disabled authorization")
	}
	if _, err := registry.Authenticate(t.Context(), "agent", "none", ""); err != nil {
		t.Fatal("registered client cannot revoke its own token")
	}
	if _, err := registry.Authenticate(t.Context(), "unknown", "none", ""); err == nil {
		t.Fatal("unknown client authenticated")
	}
	h := protocolFixture(t, cfg)
	protocolRequest(t, h, "POST", "/api/oauth/revoke", 204)
	protocolRequest(t, h, "POST", "/api/oauth/token", 404)
	protocolRequest(t, h, "GET", "/api/oauth/authorize", 404)
}
