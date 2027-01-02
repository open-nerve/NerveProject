package bootstrap

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock/clocktest"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// Independent of the exchange implementation. RFC 7636 Appendix B is also
// the P1 protocol fixture. Both clients have the same registered callback.
const (
	exchangeVerifier  = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
	exchangeChallenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
	exchangeCallback  = "https://agent.example/cb"
	exchangeResource  = testPublicURL + "/api/mcp"
	exchangeScope     = "nerve.collaborate nerve.read"
)

type exchangeRig struct {
	composition composition
	world       issueWorld
	cfg         config.Config
	clock       *clocktest.Fixed
	secret      string
	router      http.Handler
	service     *identity.Delegations
}

func newExchangeRig(t *testing.T) *exchangeRig {
	t.Helper()
	e := &exchangeRig{}
	e.world = newIssueWorldWith(t, func(c *config.Config) { c.Auth.JWT.PrivateKeyFile = writeFile(t, newKeyPEM(t)); e.cfg = *c })
	e.clock = clocktest.At(time.Now())
	e.cfg.MCP = config.MCPConfig{Enabled: true, PublicURL: testPublicURL, ClientsFile: filepath.Join(t.TempDir(), "registered.json")}
	e.secret = rand.Text()
	registrations := fmt.Sprintf(`[
    {"client_id":"public","client_name":"Agent","multiple":true,"redirect_uris":["%s"],"token_endpoint_auth_method":"none"},
    {"client_id":"unbound","client_name":"Pending","redirect_uris":["%s"],"token_endpoint_auth_method":"none"},
    {"client_id":"private","client_name":"Agent","redirect_uris":["%s"],"token_endpoint_auth_method":"client_secret_basic","secret_sha256":"%x"}
    ]`, exchangeCallback, exchangeCallback, exchangeCallback, sha256.Sum256([]byte(e.secret)))
	if err := os.WriteFile(e.cfg.MCP.ClientsFile, []byte(registrations), 0600); err != nil {
		t.Fatal(err)
	}
	e.restart(t)
	return e
}

// Rebuild the server-side state from registration and database only. Even
// the unrelated internal session signing key is fresh after every restart.
func (e *exchangeRig) restart(t *testing.T) {
	t.Helper()
	m := e.prepare(t)
	if err := m.ReconcileClients(pgtest.Soon(t)); err != nil {
		t.Fatal(err)
	}
}

func (e *exchangeRig) prepare(t *testing.T) *identity.Module {
	t.Helper()
	c := composedOn(e.world.pool, e.cfg)
	c.live.issue = issue.New(c.issueDeps())
	c.live.project = project.New(c.projectDeps())
	c.live.planning = planning.New(c.planningDeps(c.live.issue))
	c.live.navigation = navigation.New(c.navigationDeps())
	c.live.notification = notification.New(c.notificationDeps())
	c.businessClock.Base = e.clock
	c.limiter = ratelimit.New(time.Now)
	var err error
	if c.keys, err = identity.LoadKeys(nil, c.logger); err != nil {
		t.Fatal(err)
	}
	if c.invitations, err = invitationMAC(c.keys); err != nil {
		t.Fatal(err)
	}
	signing, err := readSigningKey(c.cfg.Auth.JWT.PrivateKeyFile)
	if err != nil {
		t.Fatal(err)
	}
	transferKeys, err := identity.LoadKeys(signing, c.logger)
	if err != nil {
		t.Fatal(err)
	}
	c.webhookSealer, err = transferKeys.Sealer(webhook.SecretSealerPurpose)
	if err != nil {
		t.Fatal(err)
	}
	c.webhookOutbound, err = newWebhookOutbound(e.cfg)
	if err != nil {
		t.Fatal(err)
	}
	c.live.webhook = c.webhookModule(c.live.issue, c.live.planning, c.live.project)
	c.storage, err = newAssets(t.Context(), c.cfg.Files, transferKeys, c.logger)
	if err != nil {
		t.Fatal(err)
	}
	if c.storage.close != nil {
		t.Cleanup(func() { _ = c.storage.close() })
	}
	c.live.workspace = workspace.New(c.workspaceDeps())
	c.live.asset, err = c.assetModule(c.live.workspace, c.live.project, c.live.issue)
	if err != nil {
		t.Fatal(err)
	}
	m, err := c.identityModule(workspace.New(c.workspaceDeps()))
	if err != nil {
		t.Fatal(err)
	}
	e.composition = c
	e.service = m.Delegations()
	e.service.Handoffs = c
	e.service.Destinations = c
	e.service.Targets = exchangeTargets{e.service.Targets}
	p := m.Protocol()
	r := httpserver.NewRouter(c.logger)
	mountOAuth(r, c, p.Clients, p.Authorize, p.Token, p.Revoke, c.resource(e.service))
	e.router = r
	return m
}

// P2 has no released tools. Inject only one fixture read into the real
// membership snapshots, leaving project visibility, epochs and locks intact.
type exchangeTargets struct{ identity.ConsentTargets }

func (a exchangeTargets) ListConsentTargets(ctx context.Context, user uuid.UUID, scope string) ([]identity.ConsentWorkspace, []identity.ConsentRight, error) {
	ws, rights, err := a.ConsentTargets.ListConsentTargets(ctx, user, scope)
	for i := range ws {
		for j := range ws[i].Projects {
			ws[i].Projects[j].Rights = []string{"R.issue"}
		}
	}
	return ws, rights, err
}

type exchangeCode struct {
	raw   string
	grant uuid.UUID
}

// Start at the boundary after consent, writing only a digest of the code.
// The client digest and project membership are independently checked on use.
func (e *exchangeRig) issue(t *testing.T, id string, persistent bool) exchangeCode {
	t.Helper()
	ctx := pgtest.Soon(t)
	c, err := e.service.Clients.Resolve(ctx, id, exchangeCallback)
	if err != nil {
		t.Fatal(err)
	}
	w := e.world
	at := e.clock.Now()
	ttl := 11 * time.Minute
	if persistent {
		ttl = 30 * 24 * time.Hour
	}
	selection := fmt.Sprintf(`{"Name":"agent-test","Application":"Agent","Scope":"%s","Persistent":%t,"Epoch":1,"Rights":["R.issue"]}`, exchangeScope, persistent)
	grant := uuid.NewV7()
	if _, err := w.pool.Exec(ctx, `INSERT INTO oauth_grants(id,connection_id,version,user_id,client_id,client_digest,issuer,resource,
        redirect_uri,workspace_id,membership_epoch,selection,created_at,expires_at)
        VALUES ($1,$2,1,$3,$4,$5,$6,$7,$8,$9,1,$10,$11,$12)`,
		grant, uuid.NewV7(), w.ids["alice"], id, c.Digest, testPublicURL, exchangeResource, exchangeCallback, w.acme, selection, at, at.Add(ttl)); err != nil {
		t.Fatal(err)
	}
	if _, err := w.pool.Exec(ctx, `INSERT INTO oauth_project_limits(grant_id,project_id,membership_epoch,own_only,rights)
        VALUES ($1,$2,1,false,ARRAY['R.issue'])`, grant, w.web); err != nil {
		t.Fatal(err)
	}
	var buf [32]byte
	rand.Read(buf[:])
	raw := base64.RawURLEncoding.EncodeToString(buf[:])
	hash := sha256.Sum256([]byte(raw))
	if _, err := w.pool.Exec(ctx, `INSERT INTO oauth_credentials(digest,grant_id,kind,family_id,scope,challenge,session_id,expires_at)
        VALUES($1,$2,'code',$3,$4,$5,$6,$7)`, hash[:], grant, uuid.NewV7(), exchangeScope, exchangeChallenge, uuid.NewV7(), at.Add(time.Minute)); err != nil {
		t.Fatal(err)
	}
	return exchangeCode{raw: raw, grant: grant}
}

func (c exchangeCode) form() url.Values {
	return url.Values{"grant_type": {"authorization_code"}, "code": {c.raw}, "code_verifier": {exchangeVerifier}, "resource": {exchangeResource}, "client_id": {"public"}}
}

func refreshForm(token string) url.Values {
	return url.Values{"grant_type": {"refresh_token"}, "refresh_token": {token}, "resource": {exchangeResource}, "client_id": {"public"}}
}

func (e *exchangeRig) post(endpoint string, v url.Values, basic string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, testPublicURL+"/api/oauth/"+endpoint, strings.NewReader(v.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	if basic != "" {
		req.SetBasicAuth("private", basic)
	}
	w := httptest.NewRecorder()
	e.router.ServeHTTP(w, req)
	return w
}

type exchangeResponse struct {
	Error   string `json:"error"`
	Access  string `json:"access_token"`
	Refresh string `json:"refresh_token"`
	Scope   string `json:"scope"`
	Type    string `json:"token_type"`
	Expires int64  `json:"expires_in"`
}

func readExchange(t *testing.T, w *httptest.ResponseRecorder, status int, reason string) exchangeResponse {
	t.Helper()
	var out exchangeResponse
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatalf("non-JSON token response, HTTP %d", w.Code)
	}
	if w.Code != status || out.Error != reason || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("token status %d, expected %d (%s), response matched expected error=%v", w.Code, status, reason, out.Error == reason)
	}
	if status == http.StatusOK {
		if out.Type != "Bearer" || len(out.Access) != 43 || out.Scope == "" || out.Expires <= 0 || out.Expires > 600 || w.Header().Get("Pragma") != "no-cache" {
			t.Fatal("invalid token response")
		}
	} else if out.Access != "" || out.Refresh != "" || out.Scope != "" || out.Expires != 0 || out.Type != "" {
		t.Fatal("credential in token error")
	}
	return out
}

func (e *exchangeRig) access(t *testing.T, raw string, valid bool) {
	t.Helper()
	a, err := e.service.Access(pgtest.Soon(t), raw)
	if (err == nil) != valid {
		t.Fatalf("expected valid=%v, got successful access=%v", valid, err == nil)
	}
	if valid && (len(a.Projects) != 1 || a.Projects[0].ProjectID != e.world.web || a.Grant.UserID != e.world.ids["alice"]) {
		t.Fatal("wrong subject or project")
	}
}

func TestOAuthExchangeBinding(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	code := e.issue(t, "public", true)
	e.restart(t)
	for _, tc := range []struct{ key, value, reason string }{
		{"code_verifier", strings.Repeat("v", 43), "invalid_grant"},
		{"code_verifier", "", "invalid_grant"},
		{"redirect_uri", exchangeCallback + "/other", "invalid_grant"},
		{"resource", testPublicURL + "/api/v0", "invalid_target"},
		{"resource", "", "invalid_target"},
		{"scope", "nerve.delegate", "invalid_scope"},
		{"refresh_token", "other", "invalid_request"},
	} {
		v := code.form()
		v.Set(tc.key, tc.value)
		readExchange(t, e.post("token", v, ""), 400, tc.reason)
	}
	v := code.form()
	v.Del("code_verifier")
	v.Set("verifier", exchangeVerifier)
	readExchange(t, e.post("token", v, ""), 400, "invalid_grant")
	for _, key := range []string{"client_id", "code", "resource", "code_verifier", "grant_type"} {
		v = code.form()
		v.Add(key, v.Get(key))
		readExchange(t, e.post("token", v, ""), 400, "invalid_request")
	}
	v = code.form()
	v.Del("client_id")
	readExchange(t, e.post("token", v, e.secret), 400, "invalid_grant")
	v = code.form()
	v.Set("extension", "ignored")
	pair := readExchange(t, e.post("token", v, ""), 200, "")
	if pair.Expires != 600 || len(pair.Refresh) != 43 || pair.Scope != exchangeScope {
		t.Fatal("wrong lifetime, scope or offline grant")
	}
	e.restart(t)
	e.access(t, pair.Access, true)
	e.access(t, pair.Refresh, false)
	e.access(t, code.raw, false)
	readExchange(t, e.post("token", v, ""), 400, "invalid_grant")
	e.restart(t)
	e.access(t, pair.Access, false)
	readExchange(t, e.post("token", refreshForm(pair.Refresh), ""), 400, "invalid_grant")
}
func TestOAuthExchangeAuthorize(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	standard := func() url.Values {
		return url.Values{"response_type": {"code"}, "client_id": {"public"}, "state": {"a b+%&授权"}, "redirect_uri": {exchangeCallback},
			"code_challenge": {exchangeChallenge}, "code_challenge_method": {"S256"}, "resource": {exchangeResource}}
	}
	send := func(v url.Values) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodGet, testPublicURL+"/api/oauth/authorize?"+v.Encode(), nil)
		w := httptest.NewRecorder()
		e.router.ServeHTTP(w, r)
		return w
	}
	v := standard()
	v.Set("extension", "ignored")
	w := send(v)
	if w.Code != 303 || !strings.HasPrefix(w.Header().Get("Location"), testPublicURL+"/settings/connections/authorize#request=") || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("standard request did not start consent, HTTP %d", w.Code)
	}
	for _, reason := range []string{"alias", "no_method", "plain", "bad_resource"} {
		v = standard()
		expected := "invalid_request"
		switch reason {
		case "alias":
			v.Del("code_challenge")
			v.Del("code_challenge_method")
			v.Set("challenge", exchangeChallenge)
			v.Set("challenge_method", "S256")
		case "no_method":
			v.Del("code_challenge_method")
		case "plain":
			v.Set("code_challenge_method", "plain")
		case "bad_resource":
			v.Set("resource", testPublicURL+"/api/v0")
			expected = "invalid_target"
		}
		w = send(v)
		loc, err := url.Parse(w.Header().Get("Location"))
		if err != nil || w.Code != 303 || loc.Scheme+"://"+loc.Host+loc.Path != exchangeCallback ||
			loc.Query().Get("iss") != testPublicURL || loc.Query().Get("state") != v.Get("state") || loc.Query().Get("error") != expected || loc.Query().Has("code") {
			t.Fatalf("%s returned an unsafe authorization response (HTTP %d)", reason, w.Code)
		}
	}
	for key := range standard() {
		v = standard()
		v.Add(key, v.Get(key))
		if w = send(v); w.Code != 400 || w.Header().Get("Location") != "" {
			t.Fatalf("duplicated %s caused an unsafe redirect", key)
		}
	}
	v = standard()
	v.Set("redirect_uri", exchangeCallback+"?other")
	if w = send(v); w.Code != 400 || w.Header().Get("Location") != "" {
		t.Fatal("unregistered redirect reached browser")
	}
}

func TestOAuthExchangeBasicAndRevoke(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	code := e.issue(t, "private", true)
	v := code.form()
	v.Set("redirect_uri", exchangeCallback)
	v.Set("client_id", "private")
	readExchange(t, e.post("token", v, ""), 401, "invalid_client")
	readExchange(t, e.post("token", v, e.secret), 401, "invalid_client")
	v.Set("client_secret", e.secret)
	readExchange(t, e.post("token", v, ""), 401, "invalid_client")
	v.Del("client_secret")
	v.Del("client_id")
	bad := e.post("token", v, "incorrect")
	readExchange(t, bad, 401, "invalid_client")
	if !strings.HasPrefix(bad.Header().Get("WWW-Authenticate"), "Basic ") {
		t.Fatal("missing authentication challenge")
	}
	pair := readExchange(t, e.post("token", v, e.secret), 200, "")
	readExchange(t, e.post("token", refreshForm(pair.Refresh), ""), 400, "invalid_grant")
	v = refreshForm(pair.Refresh)
	v.Del("client_id")
	next := readExchange(t, e.post("token", v, e.secret), 200, "")
	if pair.Refresh == next.Refresh || pair.Access == next.Access {
		t.Fatal("credentials did not rotate")
	}
	revoke := url.Values{"token": {next.Refresh}, "client_id": {"public"}}
	if w := e.post("revoke", revoke, ""); w.Code != 200 || w.Body.Len() != 0 {
		t.Fatal("other client learned token ownership")
	}
	e.access(t, next.Access, true)
	revoke.Del("client_id")
	e.cfg.MCP.Enabled = false
	e.restart(t)
	for range 2 {
		if w := e.post("revoke", revoke, e.secret); w.Code != 200 || w.Body.Len() != 0 || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("revoke failed while disabled, HTTP %d", w.Code)
		}
	}
	e.cfg.MCP.Enabled = true
	e.restart(t)
	e.access(t, next.Access, false)
	e.access(t, pair.Access, false)
	v = refreshForm(next.Refresh)
	v.Del("client_id")
	readExchange(t, e.post("token", v, e.secret), 400, "invalid_grant")
	// Disabling a single registration also invalidates issued access.
	code = e.issue(t, "public", true)
	pair = readExchange(t, e.post("token", code.form(), ""), 200, "")
	e.cfg.MCP.ClientsFile = ""
	e.restart(t)
	e.access(t, pair.Access, false)
	readExchange(t, e.post("token", refreshForm(pair.Refresh), ""), 401, "invalid_client")
}

func TestOAuthExchangeLifetimes(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	code := e.issue(t, "public", true)
	e.clock.Advance(time.Minute)
	readExchange(t, e.post("token", code.form(), ""), 400, "invalid_grant")
	code = e.issue(t, "public", false)
	e.clock.Advance(time.Minute - time.Second)
	once := readExchange(t, e.post("token", code.form(), ""), 200, "")
	if once.Refresh != "" || once.Expires != 600 {
		t.Fatal("non-persistent exchange must issue only a ten-minute access token")
	}
	e.access(t, once.Access, true)
	e.clock.Advance(600 * time.Second)
	e.access(t, once.Access, false)
	var deadline time.Time
	if err := e.world.pool.QueryRow(pgtest.Soon(t), "SELECT expires_at FROM oauth_grants WHERE id=$1", code.grant).Scan(&deadline); err != nil || !deadline.Equal(e.clock.Now()) {
		t.Fatal("non-persistent connection outlived its only access")
	}
	code = e.issue(t, "public", true)
	pair := readExchange(t, e.post("token", code.form(), ""), 200, "")
	e.clock.Advance(600*time.Second - time.Microsecond)
	e.access(t, pair.Access, true)
	e.clock.Advance(time.Microsecond)
	e.access(t, pair.Access, false)
	v := refreshForm(pair.Refresh)
	v.Set("resource", testPublicURL+"/api/oauth")
	readExchange(t, e.post("token", v, ""), 400, "invalid_target")
	v = refreshForm(pair.Refresh)
	v.Set("scope", "nerve.read")
	narrowed := readExchange(t, e.post("token", v, ""), 200, "")
	if narrowed.Scope != "nerve.read" || narrowed.Refresh == pair.Refresh {
		t.Fatal("refresh did not narrow or rotate")
	}
	v = refreshForm(narrowed.Refresh)
	v.Set("scope", exchangeScope)
	readExchange(t, e.post("token", v, ""), 400, "invalid_scope")
	const day = 24 * time.Hour
	e.clock.Advance(7 * day)
	readExchange(t, e.post("token", refreshForm(narrowed.Refresh), ""), 400, "invalid_grant")

	code = e.issue(t, "public", true)
	pair = readExchange(t, e.post("token", code.form(), ""), 200, "")
	for _, step := range []time.Duration{6 * day, 6 * day, 6 * day, 6 * day, 6*day - time.Minute} {
		e.clock.Advance(step)
		pair = readExchange(t, e.post("token", refreshForm(pair.Refresh), ""), 200, "")
		if pair.Scope != exchangeScope {
			t.Fatal("refresh without scope changed original scope")
		}
	}
	if pair.Expires != 60 {
		t.Fatal("access not capped at grant deadline")
	}
	e.clock.Advance(time.Minute)
	e.access(t, pair.Access, false)
	readExchange(t, e.post("token", refreshForm(pair.Refresh), ""), 400, "invalid_grant")
}

// Both requests have read the credential as unspent and entered their own
// transaction before either can acquire a permission guard or grant lock.
type exchangeGate struct {
	identity.ConsentTargets
	entered chan struct{}
	resume  chan struct{}
}

func (g *exchangeGate) ProtectConsentTarget(ctx context.Context, ws, user uuid.UUID) error {
	select {
	case g.entered <- struct{}{}:
	case <-ctx.Done():
		return ctx.Err()
	}
	select {
	case <-g.resume:
		return g.ConsentTargets.ProtectConsentTarget(ctx, ws, user)
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (e *exchangeRig) race(t *testing.T, v url.Values) exchangeResponse {
	t.Helper()
	gate := &exchangeGate{ConsentTargets: e.service.Targets, entered: make(chan struct{}, 2), resume: make(chan struct{})}
	e.service.Targets = gate
	done := make(chan *httptest.ResponseRecorder, 2)
	for range 2 {
		go func() { done <- e.post("token", v, "") }()
	}
	ctx := pgtest.Soon(t)
	for range 2 {
		select {
		case <-gate.entered:
		case early := <-done:
			close(gate.resume)
			t.Fatalf("request did not enter exchange transaction, HTTP %d", early.Code)
		case <-ctx.Done():
			close(gate.resume)
			t.Fatal("timeout synchronizing exchange transactions")
		}
	}
	close(gate.resume)
	first, second := <-done, <-done
	e.service.Targets = gate.ConsentTargets
	if first.Code != 200 {
		first, second = second, first
	}
	pair := readExchange(t, first, 200, "")
	readExchange(t, second, 400, "invalid_grant")
	return pair
}

func TestOAuthExchangeConcurrentReplay(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	for _, kind := range []string{"code", "refresh"} {
		code := e.issue(t, "public", true)
		v := code.form()
		var original exchangeResponse
		want := 1
		if kind == "refresh" {
			original = readExchange(t, e.post("token", v, ""), 200, "")
			v = refreshForm(original.Refresh)
			want++
		}
		pair := e.race(t, v)
		if len(pair.Refresh) != 43 {
			t.Fatalf("no refresh issued in %s case", kind)
		}
		// Inspect a separate connection before any further operation can
		// cause a second replay. A rolled-back revocation must fail here.
		var revoked bool
		var access, refresh, spent, families, events int
		err := e.world.pool.QueryRow(pgtest.Soon(t), `
            SELECT g.revoked_at IS NOT NULL,
                (SELECT count(*) FROM delegation_events d WHERE d.connection_id=g.connection_id AND event='replay'),
                count(*) FILTER(WHERE c.kind='access'),count(*) FILTER(WHERE c.kind='refresh'),
                count(*) FILTER(WHERE c.consumed_at IS NOT NULL),count(DISTINCT c.family_id)
            FROM oauth_grants g JOIN oauth_credentials c ON c.grant_id=g.id WHERE g.id=$1 GROUP BY g.id`, code.grant).
			Scan(&revoked, &events, &access, &refresh, &spent, &families)
		if err != nil {
			t.Fatal(err)
		}
		if !revoked || events != 1 || access != want || refresh != want || spent != want || families != 1 {
			t.Fatalf("%s replay committed revoked=%t replay events=%d access=%d refresh=%d spent=%d families=%d", kind, revoked, events, access, refresh, spent, families)
		}
		e.restart(t)
		if original.Access != "" {
			e.access(t, original.Access, false)
		}
		e.access(t, pair.Access, false)
		readExchange(t, e.post("token", refreshForm(pair.Refresh), ""), 400, "invalid_grant")
		readExchange(t, e.post("token", v, ""), 400, "invalid_grant")
	}
}

func TestOAuthExchangeGrantMismatch(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	for _, change := range []string{
		"UPDATE oauth_grants SET issuer='https://other.example' WHERE id=$1",
		"UPDATE oauth_grants SET resource='https://other.example/api/mcp' WHERE id=$1",
		"UPDATE oauth_grants SET client_digest='old-registration' WHERE id=$1",
		"UPDATE oauth_grants SET membership_epoch=membership_epoch+1 WHERE id=$1",
		"UPDATE oauth_project_limits SET membership_epoch=membership_epoch+1 WHERE grant_id=$1",
	} {
		code := e.issue(t, "public", true)
		if _, err := e.world.pool.Exec(pgtest.Soon(t), change, code.grant); err != nil {
			t.Fatal(err)
		}
		readExchange(t, e.post("token", code.form(), ""), 400, "invalid_grant")
		var count int
		if err := e.world.pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM oauth_credentials WHERE grant_id=$1 AND (kind!='code' OR consumed_at IS NOT NULL)", code.grant).Scan(&count); err != nil {
			t.Fatal(err)
		}
		if count != 0 {
			t.Fatal("failed exchange changed credentials")
		}
	}
}

// Simulate an unavailable audit writer without logging the grant or user.
type unavailableClientLedger struct{}

func (unavailableClientLedger) RecordDelegation(context.Context, uuid.UUID, uuid.UUID, string, time.Time) error {
	return context.Canceled
}

func (e *exchangeRig) pendingInteraction(t *testing.T, clientID string, bound bool) {
	t.Helper()
	v := url.Values{"response_type": {"code"}, "client_id": {clientID}, "redirect_uri": {exchangeCallback},
		"resource": {exchangeResource}, "code_challenge": {exchangeChallenge}, "code_challenge_method": {"S256"}}
	req := httptest.NewRequest(http.MethodGet, testPublicURL+"/api/oauth/authorize?"+v.Encode(), nil)
	w := httptest.NewRecorder()
	e.router.ServeHTTP(w, req)
	if w.Code != 303 {
		t.Fatalf("create interaction: HTTP %d", w.Code)
	}
	if !bound {
		return
	}
	u, err := url.Parse(w.Header().Get("Location"))
	if err != nil || !strings.HasPrefix(u.Fragment, "request=") {
		t.Fatal("missing consent request")
	}
	hash := sha256.Sum256([]byte(strings.TrimPrefix(u.Fragment, "request=")))
	csrf := sha256.Sum256([]byte(rand.Text()))
	result, err := e.world.pool.Exec(pgtest.Soon(t), "UPDATE oauth_interactions SET user_id=$1,session_id=$2,csrf_hash=$3 WHERE handle_hash=$4", e.world.ids["alice"], uuid.NewV7(), csrf[:], hash[:])
	if err != nil || result.RowsAffected() != 1 {
		t.Fatal("binding consent request")
	}
}

func (e *exchangeRig) checkPolicyEffects(t *testing.T, revoked, pending int) {
	t.Helper()
	var grants, interactions, events int
	if err := e.world.pool.QueryRow(pgtest.Soon(t), `SELECT
        (SELECT count(*) FROM oauth_grants WHERE revoked_at IS NOT NULL),
        (SELECT count(*) FROM oauth_interactions WHERE decided_at IS NULL OR csrf_hash IS NOT NULL),
        (SELECT count(*) FROM delegation_events WHERE event='invalidated')`).Scan(&grants, &interactions, &events); err != nil {
		t.Fatal(err)
	}
	if grants != revoked || events != revoked || pending != interactions {
		t.Fatalf("observed grants=%d interactions=%d events=%d, expected revoked=%d pending=%d", grants, interactions, events, revoked, pending)
	}
}

func TestOAuthExchangeRetireClient(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	code := e.issue(t, "public", true)
	pair := readExchange(t, e.post("token", code.form(), ""), 200, "")
	unused := e.issue(t, "public", true)
	confidential := e.issue(t, "private", true).form()
	confidential.Del("client_id")
	other := readExchange(t, e.post("token", confidential, e.secret), 200, "")
	e.pendingInteraction(t, "unbound", false)
	e.pendingInteraction(t, "public", true)
	original := e.cfg.MCP
	e.cfg.MCP = config.MCPConfig{}
	e.restart(t)
	e.access(t, pair.Access, false)
	e.cfg.MCP = original
	e.restart(t)
	e.access(t, pair.Access, true)
	e.checkPolicyEffects(t, 0, 2)

	// Keep a second registration identical while withdrawing only public.
	private := filepath.Join(t.TempDir(), "remaining.json")
	doc := fmt.Sprintf(`[{"client_id":"private","client_name":"Agent","redirect_uris":["%s"],"token_endpoint_auth_method":"client_secret_basic","secret_sha256":"%x"}]`,
		exchangeCallback, sha256.Sum256([]byte(e.secret)))
	if err := os.WriteFile(private, []byte(doc), 0600); err != nil {
		t.Fatal(err)
	}
	e.cfg.MCP.ClientsFile = private
	failed := e.prepare(t)
	failed.Delegations().Audit = unavailableClientLedger{}
	if err := failed.ReconcileClients(pgtest.Soon(t)); err == nil {
		t.Fatal("missing audit accepted")
	}
	e.checkPolicyEffects(t, 0, 2)
	// Exercise the actual post-migration startup hook. No token or client
	// operation is invoked while the registration is withdrawn.
	cfg := testConfig(t, e.cfg.Database.URL, false)
	cfg.MCP = e.cfg.MCP
	startApp(t, cfg, migrations.FS())
	e.checkPolicyEffects(t, 2, 0)
	e.cfg.MCP = original
	e.restart(t)
	e.access(t, other.Access, true)
	e.access(t, pair.Access, false)
	readExchange(t, e.post("token", unused.form(), ""), 400, "invalid_grant")
	readExchange(t, e.post("token", refreshForm(pair.Refresh), ""), 400, "invalid_grant")
	e.checkPolicyEffects(t, 2, 0)
}

func TestOAuthExchangeRetireDynamic(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	e.cfg.MCP.DCRRedirectURIs = []string{exchangeCallback}
	e.restart(t)
	for _, viaPolicy := range []bool{false, true} {
		w := httptest.NewRecorder()
		doc := fmt.Sprintf(`{"client_name":"DCR","token_endpoint_auth_method":"none","redirect_uris":["%s"],"scope":"nerve.read nerve.collaborate"}`, exchangeCallback)
		r := httptest.NewRequest(http.MethodPost, testPublicURL+"/api/oauth/register", strings.NewReader(doc))
		r.Header.Set("Content-Type", "application/json")
		e.router.ServeHTTP(w, r)
		var c struct {
			ID string `json:"client_id"`
		}
		if w.Code != 201 || json.Unmarshal(w.Body.Bytes(), &c) != nil || c.ID == "" {
			t.Fatalf("dynamic registration failed: HTTP %d", w.Code)
		}
		v := e.issue(t, c.ID, true).form()
		v.Set("client_id", c.ID)
		pair := readExchange(t, e.post("token", v, ""), 200, "")
		e.access(t, pair.Access, true)
		if viaPolicy {
			e.cfg.MCP.DCRRedirectURIs = []string{"https://agent.example/another"}
		} else if _, err := e.world.pool.Exec(pgtest.Soon(t), "UPDATE oauth_clients SET disabled_at=$2 WHERE id=$1", c.ID, e.clock.Now()); err != nil {
			t.Fatal(err)
		} else {
			e.access(t, pair.Access, false)
		}
		e.restart(t)
		e.access(t, pair.Access, false)
		e.cfg.MCP.DCRRedirectURIs = []string{exchangeCallback}
		if _, err := e.world.pool.Exec(pgtest.Soon(t), "UPDATE oauth_clients SET disabled_at=NULL WHERE id=$1", c.ID); err != nil {
			t.Fatal(err)
		}
		e.restart(t)
		e.access(t, pair.Access, false)
		v = refreshForm(pair.Refresh)
		v.Set("client_id", c.ID)
		readExchange(t, e.post("token", v, ""), 400, "invalid_grant")
	}
	e.checkPolicyEffects(t, 2, 0)
}
