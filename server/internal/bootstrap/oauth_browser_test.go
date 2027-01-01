package bootstrap

import (
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
)

func browserConfig(t *testing.T) func(*config.Config) {
	t.Helper()
	file := filepath.Join(t.TempDir(), "clients.json")
	if err := os.WriteFile(file, []byte(`[{"client_id":"public","client_name":"Studio","redirect_uris":["https://agent.example/cb"],"multiple":true,"token_endpoint_auth_method":"none"}]`), 0600); err != nil {
		t.Fatal(err)
	}
	return func(cfg *config.Config) {
		cfg.MCP = config.MCPConfig{Enabled: true, PublicURL: testPublicURL, ClientsFile: file}
	}
}

func pendingBrowser(t *testing.T, base string, cookie *http.Cookie) (string, *http.Cookie) {
	t.Helper()
	return pendingBrowserWithScope(t, base, cookie, "")
}

func pendingBrowserWithScope(t *testing.T, base string, cookie *http.Cookie, scope string) (string, *http.Cookie) {
	t.Helper()
	v := url.Values{"response_type": {"code"}, "client_id": {"public"}, "redirect_uri": {exchangeCallback}, "resource": {exchangeResource}, "code_challenge": {exchangeChallenge}, "code_challenge_method": {"S256"}, "state": {"a+b & %"}}
	if scope != "" {
		v.Set("scope", scope)
	}
	r := newRequest(t, http.MethodGet, base+"/api/oauth/authorize?"+v.Encode(), "", nil)
	origin, _ := url.Parse(testPublicURL)
	r.Host = origin.Host
	if cookie != nil {
		r.AddCookie(cookie)
	}
	noJump := *client
	noJump.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	res, err := noJump.Do(r)
	if err != nil {
		t.Fatal("could not begin interaction")
	}
	defer func() { _ = res.Body.Close() }()
	handle, ok := strings.CutPrefix(res.Header.Get("Location"), testPublicURL+"/settings/connections/authorize#request=")
	if res.StatusCode != 303 || !ok || len(handle) != 43 || len(res.Cookies()) != 1 {
		t.Fatalf("expected one private pending interaction, HTTP %d", res.StatusCode)
	}
	next := res.Cookies()[0]
	if !next.Secure || !next.HttpOnly || next.SameSite != http.SameSiteLaxMode || next.Domain != "" || next.Path != "/" || !strings.HasPrefix(next.Name, "__Host-") {
		t.Fatal("browser locator lacks protection")
	}
	return handle, next
}

func browserRequests(token, handle string) map[string]heldWrite {
	out := map[string]heldWrite{}
	for path, body := range map[string]string{
		"consents":          `{"handle":"test"}`,
		"consents/decision": `{"handle":"test","decision_token":"token","allow":false}`,
		"consents/verify":   `{"handle":"test","decision_token":"token","password":"Tr0ub4dor&3","choice":{"workspace_id":"0199a2b4-0000-7000-8000-000000000003","projects":[],"rights":[],"all_projects":true,"future_read":false,"persistent":false,"name":"Test","keep_existing":false,"snapshot":"test"}}`,
		"connections/0199a2b4-0000-7000-8000-000000000003/disconnect": `{"version":1,"decision_token":"token"}`,
		"connections": "", "connections/0199a2b4-0000-7000-8000-000000000003": "",
	} {
		id := map[string]string{"consents": "presentConsent", "consents/verify": "verifyConsent", "consents/decision": "decideConsent", "connections": "listConnections", "connections/0199a2b4-0000-7000-8000-000000000003": "getConnection", "connections/0199a2b4-0000-7000-8000-000000000003/disconnect": "disconnectConnection"}[path]
		method := http.MethodPost
		if body == "" {
			method = http.MethodGet
		}
		out[id] = heldWrite{method, "/api/v0/me/" + path, token, strings.Replace(body, `"handle":"test"`, `"handle":"`+handle+`"`, 1)}
	}
	return out
}
func browserCall(t *testing.T, contract *apitest.Contract, base string, w heldWrite, cookie *http.Cookie, origin string) (int, string) {
	t.Helper()
	var body []byte
	if w.body != "" {
		body = []byte(w.body)
	}
	req := newRequest(t, w.method, base+w.path, w.token, body)
	if cookie != nil {
		req.AddCookie(cookie)
	}
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	contract.CheckRequest(t, req)
	res, out := send(t, req)
	contract.CheckResponse(t, req, res)
	if (strings.HasPrefix(w.path, "/api/v0/me/con") || strings.HasPrefix(w.path, "/api/v0/me/approvals")) && res.Header.Get("Cache-Control") != "no-store" {
		t.Errorf("unsafe cache policy for %s", w.path)
	}
	return res.StatusCode, string(out)
}

func TestOAuthManagementRequiresSession(t *testing.T) {
	t.Parallel()
	w := newIssueWorldWith(t, browserConfig(t))
	sess := registerAccount(t, w.contract, w.base, "browser@corp.com")
	pat := createPAT(t, w.contract, w.base, sess.AccessToken)
	handle, cookie := pendingBrowser(t, w.base, nil)
	cases := browserRequests(pat.Token, handle)
	for name, test := range matrixExempt.forbidden {
		if test == t.Name() {
			if _, ok := cases[name]; !ok {
				t.Errorf("missing PAT refusal for %s", name)
			}
		}
	}
	for name, request := range cases {
		status, body := browserCall(t, w.contract, w.base, request, cookie, testPublicURL)
		if status != http.StatusForbidden || problemCode(t, []byte(body)) != cellForbidden.code {
			t.Errorf("PAT %s did not receive forbidden, status %d", name, status)
		}
	}
	req := browserRequests(sess.AccessToken, handle)["presentConsent"]
	for _, origin := range []string{"", "https://other.example", testPublicURL} {
		status, _ := browserCall(t, w.contract, w.base, req, nil, origin)
		if status != 403 {
			t.Errorf("missing cookie %d", status)
		}
	}
	status, body := browserCall(t, w.contract, w.base, req, cookie, testPublicURL)
	var view struct {
		Decision string `json:"decision_token"`
	}
	if status != 200 || json.Unmarshal([]byte(body), &view) != nil || view.Decision == "" {
		t.Fatalf("consent returned %d", status)
	}
}
