package httpadapter_test

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Every problem code the module's operations declare must be answered by a
// test here (M2 design 3.11), whichever module produces it (M3 design 9.4).
func TestMain(m *testing.M) { apitest.Main(m, "webhook") }

var (
	aliceID = uuid.MustParse("0199a2b4-0000-7000-8000-000000000001")
	bobID   = uuid.MustParse("0199a2b4-0000-7000-8000-000000000002")
	acmeID  = uuid.MustParse("0199a2b4-0000-7000-8000-00000000000a")
	hookID  = uuid.MustParse("0199a2b4-0000-7000-8000-0000000000c1")
	otherID = uuid.MustParse("0199a2b4-0000-7000-8000-0000000000c2")
	created = time.Date(2026, 11, 20, 10, 0, 0, 123456000, time.UTC)
	changed = created.Add(time.Hour)
	errGone = errors.New("connection reset")
)

// The paths of the module's operations on acme's webhooks and on hookID.
const (
	listPath       = "/api/v0/workspaces/acme/webhooks"
	hookPath       = "/api/v0/webhooks/0199a2b4-0000-7000-8000-0000000000c1"
	secretPath     = hookPath + "/regenerate-secret"
	pingPath       = hookPath + "/ping"
	deliveriesPath = hookPath + "/deliveries"
	aSecret        = "nrv_whs_AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8"
)

// fakeAuth accepts the token "alice" as her account.
type fakeAuth struct{}

func (fakeAuth) Authenticate(ctx context.Context, token string) (context.Context, string, error) {
	if token == "alice" {
		return shared.WithActor(ctx, shared.Actor{UserID: aliceID, SessionID: uuid.NewV7()}), "session:alice", nil
	}
	return nil, "", shared.Unauthenticated()
}

// newServer serves the module's API over the use cases uc, as bootstrap
// mounts it.
func newServer(t *testing.T, uc httpadapter.UseCases) http.Handler {
	t.Helper()
	logger := slog.New(slog.DiscardHandler)
	router := httpserver.NewRouter(logger)
	limit := ratelimit.New(time.Now).Bucket("test", ratelimit.Rate{PerMinute: 600, Burst: 100})
	api, err := httpserver.NewAPI(httpserver.APIConfig{
		Logger: logger, Authenticator: fakeAuth{}, MaxBodyBytes: 4096, RequestTimeout: 5 * time.Second, IPv6PrefixLen: 64,
		Anonymous: limit, Authenticated: limit, AuthFailure: limit,
	})
	if err != nil {
		t.Fatal(err)
	}
	httpadapter.Register(router, api, uc)
	return router
}

// do serves req and checks the answer against the contract.
func do(t *testing.T, h http.Handler, req *http.Request) (*http.Response, string) {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	res := rec.Result()
	apitest.Load(t).CheckResponse(t, req, res)
	body, _ := io.ReadAll(res.Body)
	return res, string(body)
}

// request is alice's request, with body as JSON, if any.
func request(method, path, body string) *http.Request {
	var r io.Reader
	if body != "" {
		r = strings.NewReader(body)
	}
	req := httptest.NewRequest(method, path, r)
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	req.Header.Set("Authorization", "Bearer alice")
	return req
}

// sameJSON tells whether got and want are the same JSON value: each key
// there or not alike, null apart from false and from a key left out.
func sameJSON(t *testing.T, got, want string) bool {
	t.Helper()
	var g, w any
	if err := json.Unmarshal([]byte(want), &w); err != nil {
		t.Fatalf("the wanted %s: %v", want, err)
	}
	return json.Unmarshal([]byte(got), &g) == nil && reflect.DeepEqual(g, w)
}

// call is what a use case was asked: the caller, the operation, and what
// it names and gives.
type call struct {
	Caller uuid.UUID
	Op     string
	ID     uuid.UUID
	Slug   string
	New    app.NewWebhook
	Patch  domain.Patch
	Limit  *int
	Cursor *string
}

// fakes are the module's use cases, each a fake that records its call and
// answers list, view, withSecret, delivery, page, or err.
type fakes struct {
	calls      []call
	list       []app.View
	view       app.View
	withSecret app.WithSecret
	delivery   uuid.UUID
	page       app.DeliveryPage
	err        error
}

// record keeps c, asked by the caller of ctx (the zero id when none).
func (f *fakes) record(ctx context.Context, c call) {
	if actor, err := shared.RequireActor(ctx); err == nil {
		c.Caller = actor.UserID
	}
	f.calls = append(f.calls, c)
}

type (
	fakeList       struct{ *fakes }
	fakeGet        struct{ *fakes }
	fakeCreate     struct{ *fakes }
	fakeUpdate     struct{ *fakes }
	fakeDelete     struct{ *fakes }
	fakeRegenerate struct{ *fakes }
	fakePing       struct{ *fakes }
	fakeDeliveries struct{ *fakes }
)

func (f fakeList) Execute(ctx context.Context, slug string) ([]app.View, error) {
	f.record(ctx, call{Op: "listWebhooks", Slug: slug})
	return f.list, f.err
}

func (f fakeGet) Execute(ctx context.Context, id uuid.UUID) (app.View, error) {
	f.record(ctx, call{Op: "getWebhook", ID: id})
	return f.view, f.err
}

func (f fakeCreate) Execute(ctx context.Context, slug string, n app.NewWebhook) (app.WithSecret, error) {
	f.record(ctx, call{Op: "createWebhook", Slug: slug, New: n})
	return f.withSecret, f.err
}

func (f fakeUpdate) Execute(ctx context.Context, id uuid.UUID, p domain.Patch) (app.View, error) {
	f.record(ctx, call{Op: "updateWebhook", ID: id, Patch: p})
	return f.view, f.err
}

func (f fakeDelete) Execute(ctx context.Context, id uuid.UUID) error {
	f.record(ctx, call{Op: "deleteWebhook", ID: id})
	return f.err
}

func (f fakeRegenerate) Execute(ctx context.Context, id uuid.UUID) (app.WithSecret, error) {
	f.record(ctx, call{Op: "regenerateWebhookSecret", ID: id})
	return f.withSecret, f.err
}

func (f fakePing) Execute(ctx context.Context, id uuid.UUID) (uuid.UUID, error) {
	f.record(ctx, call{Op: "pingWebhook", ID: id})
	return f.delivery, f.err
}

func (f fakeDeliveries) Execute(ctx context.Context, id uuid.UUID, limit *int, cursor *string) (app.DeliveryPage, error) {
	f.record(ctx, call{Op: "listWebhookDeliveries", ID: id, Limit: limit, Cursor: cursor})
	return f.page, f.err
}

// useCases are f as the module's use cases.
func (f *fakes) useCases() httpadapter.UseCases {
	return httpadapter.UseCases{ListWebhooks: fakeList{f}, GetWebhook: fakeGet{f}, CreateWebhook: fakeCreate{f}, UpdateWebhook: fakeUpdate{f},
		DeleteWebhook: fakeDelete{f}, RegenerateWebhookSecret: fakeRegenerate{f}, PingWebhook: fakePing{f}, ListWebhookDeliveries: fakeDeliveries{f}}
}

// hook is alice's webhook of acme, as the use cases answer it: on, taking
// the events of work items and their comments, its secret available.
func hook() app.View {
	by := aliceID
	return app.View{Webhook: domain.Webhook{ID: hookID, WorkspaceID: acmeID, URL: "https://example.com/hooks?x=1", OwnerID: aliceID,
		Issue: true, IssueComment: true, Active: true, CreatedAt: created, UpdatedAt: changed, CreatedByID: &by, UpdatedByID: &by},
		SecretAvailable: true}
}

// hookJSON is hook as the API shows it.
const hookJSON = `{"id":"0199a2b4-0000-7000-8000-0000000000c1","workspace_id":"0199a2b4-0000-7000-8000-00000000000a",` +
	`"url":"https://example.com/hooks?x=1","owner_id":"0199a2b4-0000-7000-8000-000000000001","project":false,"issue":true,` +
	`"cycle":false,"module":false,"issue_comment":true,"is_active":true,"disabled_reason":null,"consecutive_failures":0,"failing_since":null,` +
	`"secret_available":true,"created_at":"2026-11-20T10:00:00.123456Z","updated_at":"2026-11-20T11:00:00.123456Z"}`

// withSecret is hookJSON with the secret aSecret.
var withSecret = strings.TrimSuffix(hookJSON, "}") + `,"secret":"` + aSecret + `"}`

// noSecret fails unless body, a webhook or a list of them, holds no
// secret: a read's answer never does (M8 P2b spec R15).
func noSecret(t *testing.T, body string) {
	t.Helper()
	var one map[string]any
	var list struct{ Data []map[string]any }
	if json.Unmarshal([]byte(body), &one) != nil || json.Unmarshal([]byte(body), &list) != nil {
		t.Fatalf("not a webhook or a list: %s", body)
	}
	for _, w := range append(list.Data, one) {
		if _, ok := w["secret"]; ok {
			t.Errorf("a read answered a secret: %s", body)
		}
	}
}

// A list answers the use case's webhooks, each without its secret, its
// reason null while on and named while off, and [] for none.
func TestListingTheWebhooks(t *testing.T) {
	off := hook()
	off.ID, off.URL, off.OwnerID, off.Active, off.DisabledReason, off.ConsecutiveFailures, off.FailingSince = otherID, "http://[::1]:8080/", bobID,
		false, domain.DisabledFailures, 15, &created
	off.SecretAvailable = false
	f := &fakes{list: []app.View{hook(), off}}
	res, body := do(t, newServer(t, f.useCases()), request(http.MethodGet, listPath, ""))
	offJSON := `{"id":"0199a2b4-0000-7000-8000-0000000000c2","workspace_id":"0199a2b4-0000-7000-8000-00000000000a","url":"http://[::1]:8080/",` +
		`"owner_id":"0199a2b4-0000-7000-8000-000000000002","project":false,"issue":true,"cycle":false,"module":false,"issue_comment":true,` +
		`"is_active":false,"disabled_reason":"failures","consecutive_failures":15,"failing_since":"2026-11-20T10:00:00.123456Z","secret_available":false,` +
		`"created_at":"2026-11-20T10:00:00.123456Z","updated_at":"2026-11-20T11:00:00.123456Z"}`
	if res.StatusCode != http.StatusOK || !sameJSON(t, body, `{"data":[`+hookJSON+`,`+offJSON+`]}`) {
		t.Errorf("GET %s = %d %s", listPath, res.StatusCode, body)
	}
	noSecret(t, body)
	if want := []call{{Caller: aliceID, Op: "listWebhooks", Slug: "acme"}}; !reflect.DeepEqual(f.calls, want) {
		t.Errorf("calls = %+v, want %+v", f.calls, want)
	}
	if res, body := do(t, newServer(t, (&fakes{}).useCases()), request(http.MethodGet, listPath, "")); res.StatusCode != http.StatusOK ||
		body != `{"data":[]}`+"\n" {
		t.Errorf("GET %s of none = %d %s, want 200 {\"data\":[]}", listPath, res.StatusCode, body)
	}
}

// A webhook is read by its id, without its secret, each reason named.
func TestReadingAWebhook(t *testing.T) {
	for _, reason := range []domain.DisabledReason{domain.DisabledFailures, domain.DisabledOwnerNotAdmin, domain.DisabledSecretUnavailable, domain.DisabledBacklog} {
		v := hook()
		v.Active, v.DisabledReason = false, reason
		f := &fakes{view: v}
		res, body := do(t, newServer(t, f.useCases()), request(http.MethodGet, hookPath, ""))
		want := strings.Replace(strings.Replace(hookJSON, `"is_active":true`, `"is_active":false`, 1), `"disabled_reason":null`,
			`"disabled_reason":"`+string(reason)+`"`, 1)
		if res.StatusCode != http.StatusOK || !sameJSON(t, body, want) {
			t.Errorf("GET %s, off for %s = %d %s", hookPath, reason, res.StatusCode, body)
		}
		noSecret(t, body)
		if want := []call{{Caller: aliceID, Op: "getWebhook", ID: hookID}}; !reflect.DeepEqual(f.calls, want) {
			t.Errorf("calls = %+v, want %+v", f.calls, want)
		}
	}
}

// A creation gives the use case its URL as given, unchecked, and each
// field it leaves out as the contract's default: on, taking no kind
// (WebhookCreate); each it gives as given. It answers 201, the webhook and,
// this once, its secret.
func TestCreatingAWebhook(t *testing.T) {
	everything := app.NewWebhook{URL: "x", Project: true, Issue: true, Cycle: true, Module: true, IssueComment: true}
	for _, tt := range []struct {
		body, name string
		want       app.NewWebhook
	}{
		{`{"url":" HTTP://Example.COM:443/a b "}`, "the defaults", app.NewWebhook{URL: " HTTP://Example.COM:443/a b ", Active: true}},
		{`{"url":"x","project":true,"issue":true,"cycle":true,"module":true,"issue_comment":true,"is_active":false}`, "each given", everything},
		{`{"url":"","project":false,"issue":false,"cycle":false,"module":false,"issue_comment":false,"is_active":true}`, "each given as its default",
			app.NewWebhook{Active: true}},
		{`{"url":"x","cycle":true}`, "one kind", app.NewWebhook{URL: "x", Cycle: true, Active: true}},
	} {
		f := &fakes{withSecret: app.WithSecret{View: hook(), Secret: aSecret}}
		res, body := do(t, newServer(t, f.useCases()), request(http.MethodPost, listPath, tt.body))
		if res.StatusCode != http.StatusCreated || !sameJSON(t, body, withSecret) {
			t.Errorf("POST %s, %s = %d %s", listPath, tt.name, res.StatusCode, body)
		}
		if want := []call{{Caller: aliceID, Op: "createWebhook", Slug: "acme", New: tt.want}}; !reflect.DeepEqual(f.calls, want) {
			t.Errorf("%s: calls = %+v, want %+v", tt.name, f.calls, want)
		}
	}
}

// A change gives the use case each field the body gives, the URL as given,
// and nil for each it leaves out; {} gives none. It answers the webhook
// without its secret.
func TestChangingAWebhook(t *testing.T) {
	on, off, url := true, false, " http://127.0.0.1:9/x "
	for _, tt := range []struct {
		body, name string
		want       domain.Patch
	}{
		{`{}`, "nothing", domain.Patch{}},
		{`{"url":" http://127.0.0.1:9/x "}`, "the URL", domain.Patch{URL: &url}},
		{`{"project":true}`, "project", domain.Patch{Project: &on}},
		{`{"issue":false}`, "issue", domain.Patch{Issue: &off}},
		{`{"cycle":true}`, "cycle", domain.Patch{Cycle: &on}},
		{`{"module":false}`, "module", domain.Patch{Module: &off}},
		{`{"issue_comment":true}`, "issue_comment", domain.Patch{IssueComment: &on}},
		{`{"is_active":false}`, "is_active", domain.Patch{Active: &off}},
		{`{"url":" http://127.0.0.1:9/x ","project":false,"issue":true,"cycle":false,"module":true,"issue_comment":false,"is_active":true}`,
			"each", domain.Patch{URL: &url, Project: &off, Issue: &on, Cycle: &off, Module: &on, IssueComment: &off, Active: &on}},
	} {
		f := &fakes{view: hook()}
		res, body := do(t, newServer(t, f.useCases()), request(http.MethodPatch, hookPath, tt.body))
		if res.StatusCode != http.StatusOK || !sameJSON(t, body, hookJSON) {
			t.Errorf("PATCH %s, %s = %d %s", hookPath, tt.name, res.StatusCode, body)
		}
		noSecret(t, body)
		if want := []call{{Caller: aliceID, Op: "updateWebhook", ID: hookID, Patch: tt.want}}; !reflect.DeepEqual(f.calls, want) {
			t.Errorf("%s: calls = %+v, want %+v", tt.name, f.calls, want)
		}
	}
}

// A deletion answers 204 without a body; a new secret answers the webhook
// and, this once, the secret.
func TestDeletingAWebhookAndGivingItANewSecret(t *testing.T) {
	f := &fakes{}
	if res, body := do(t, newServer(t, f.useCases()), request(http.MethodDelete, hookPath, "")); res.StatusCode != http.StatusNoContent || body != "" {
		t.Errorf("DELETE %s = %d %q, want 204 and no body", hookPath, res.StatusCode, body)
	}
	f.withSecret = app.WithSecret{View: hook(), Secret: aSecret}
	if res, body := do(t, newServer(t, f.useCases()), request(http.MethodPost, secretPath, "")); res.StatusCode != http.StatusOK ||
		!sameJSON(t, body, withSecret) {
		t.Errorf("POST %s = %d %s", secretPath, res.StatusCode, body)
	}
	want := []call{{Caller: aliceID, Op: "deleteWebhook", ID: hookID}, {Caller: aliceID, Op: "regenerateWebhookSecret", ID: hookID}}
	if !reflect.DeepEqual(f.calls, want) {
		t.Errorf("calls = %+v, want %+v", f.calls, want)
	}
}
