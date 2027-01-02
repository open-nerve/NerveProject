package httpadapter_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type busyManager struct{ httpadapter.ConnectionManager }

func (busyManager) Present(context.Context, string) (app.ConsentView, error) {
	return app.ConsentView{}, shared.ServerBusy(time.Second)
}
func (busyManager) VerifyChoice(context.Context, string, string, string, app.ConsentChoice) (string, error) {
	return "", shared.ServerBusy(time.Second)
}
func (busyManager) Decide(context.Context, string, string, bool, *app.ConsentChoice, string) (string, error) {
	return "", shared.ServerBusy(time.Second)
}
func (busyManager) PrepareDestination(context.Context, uuid.UUID, int64, string, app.DestinationInput) (app.DestinationView, error) {
	return app.DestinationView{}, shared.ServerBusy(time.Second)
}

func (busyManager) Disconnect(context.Context, uuid.UUID, int64, string) error {
	return shared.ServerBusy(time.Second)
}

func (busyManager) PresentApproval(context.Context, uuid.UUID) (app.ApprovalRecord, string, error) {
	return app.ApprovalRecord{}, "", shared.ServerBusy(time.Second)
}
func (busyManager) VerifyApproval(context.Context, uuid.UUID, string, string) (string, error) {
	return "", shared.ServerBusy(time.Second)
}
func (busyManager) DecideApproval(context.Context, uuid.UUID, string, bool, string) error {
	return shared.ServerBusy(time.Second)
}

func (busyManager) HandoffApproval(context.Context, uuid.UUID, string, app.HandoffInput) (app.HandoffResult, error) {
	return app.HandoffResult{}, shared.ServerBusy(time.Second)
}

func TestOAuthBrowserBoundary(t *testing.T) {
	const origin = "https://nerve.test"
	l := ratelimit.New(time.Now)
	h := serverWith(t, httpadapter.UseCases{}, httpadapter.Settings{Connections: busyManager{}, Issuer: origin, Limits: httpadapter.Limits{Limiter: l, PasswordUser: l.Bucket("test", ratelimit.Rate{PerMinute: 100, Burst: 100})}})
	for path, body := range map[string]string{
		"approvals": `{"approval_id":"0199a2b4-0000-7000-8000-000000000003"}`,
		"approvals/0199a2b4-0000-7000-8000-000000000003/verify":   `{"decision_token":"test","password":"test-only"}`,
		"approvals/0199a2b4-0000-7000-8000-000000000003/handoff":  `{"decision_token":"test"}`,
		"approvals/0199a2b4-0000-7000-8000-000000000003/decision": `{"decision_token":"test","allow":false}`,
		"consents":          `{"handle":"test"}`,
		"consents/decision": `{"handle":"test","decision_token":"token","allow":false}`,
		"consents/verify":   `{"handle":"test","decision_token":"token","password":"Tr0ub4dor&3","choice":{"workspace_id":"0199a2b4-0000-7000-8000-000000000003","projects":[],"rights":[],"all_projects":true,"future_read":false,"persistent":false,"name":"Test","keep_existing":false,"snapshot":"test"}}`,
		"connections/0199a2b4-0000-7000-8000-000000000003/disconnect":  `{"version":1,"decision_token":"token"}`,
		"connections/0199a2b4-0000-7000-8000-000000000003/destination": `{"version":1,"decision_token":"token","action":"create","url":"https://test.invalid"}`,
		"connections": "", "connections/0199a2b4-0000-7000-8000-000000000003": "",
	} {
		for _, check := range []struct {
			bearer, origin string
			want           int
		}{{"pat", origin, 403}, {"", origin, 401}, {"valid", "", 403}, {"valid", "https://example.org", 403}, {"valid", origin, 503}} {
			if body == "" && check.bearer == "valid" {
				continue
			}
			req := postJSON("/api/v0/me/"+path, body)
			if body == "" {
				req = httptest.NewRequest(http.MethodGet, "/api/v0/me/"+path, nil)
			}
			if check.bearer != "" {
				req.Header.Set("Authorization", "Bearer "+check.bearer)
			}
			if check.origin != "" {
				req.Header.Set("Origin", check.origin)
			}
			res, _ := apitest.Do(t, h, req)
			if res.StatusCode != check.want || res.Header.Get("Cache-Control") != "no-store" {
				t.Errorf("%s: status %d, expected %d, cache %q", path, res.StatusCode, check.want, res.Header.Get("Cache-Control"))
			}
		}
	}
}

func TestApprovalProgressRequiresSession(t *testing.T) {
	h := serverWith(t, httpadapter.UseCases{}, httpadapter.Settings{Connections: busyManager{}})
	req := httptest.NewRequest(http.MethodGet, "/api/v0/me/approvals", nil)
	req.Header.Set("Authorization", "Bearer pat")
	res, _ := apitest.Do(t, h, req)
	if res.StatusCode != 403 || res.Header.Get("Cache-Control") != "no-store" {
		t.Errorf("approval list HTTP %d", res.StatusCode)
	}
}
