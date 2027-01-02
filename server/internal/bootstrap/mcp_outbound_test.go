package bootstrap

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
)

// Access uses the actual consent, credential, project and workspace stores.
// The controlled change is made after the business result was prepared;
// dispatch and the final check share the same initial snapshot.
func verifyMCPRelease(t *testing.T, e *exchangeRig, a identity.DelegatedAccess, change func(), revoked bool) {
	t.Helper()
	c := budgetConfig()
	c.limiter = ratelimit.New(time.Now)
	if err := c.mcpRecheck(t.Context(), e.service, a); err != nil {
		t.Fatal("fresh grant not usable before change")
	}
	const protected = "private-prepared-result"
	invoked, checked := false, false
	handle := c.protocolHandler(func(_ context.Context, _ identity.DelegatedAccess, _ mcp.ToolRequest) (mcp.ToolReply, error) {
		reply := mcp.ToolReply{Text: protected, Structured: map[string]any{"data": protected}, Branch: "access", Right: "C.context"}
		change()
		invoked = true
		return reply, nil
	}, func(ctx context.Context, initial identity.DelegatedAccess) error {
		checked = true
		return c.mcpRecheck(ctx, e.service, initial)
	})
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { handle(w, r, a) })
	rec := mcpPost(t, h, modernCall, "2026-07-28", "tools/call", "get_context")
	if !invoked || !checked || strings.Contains(rec.Body.String(), protected) {
		t.Fatal("prepared result was not protected by final check")
	}
	if revoked {
		if rec.Code != 401 || rec.Header().Get("WWW-Authenticate") == "" {
			t.Fatal("revoked credentials did not require reauthorization")
		}
		return
	}
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"isError":true`) || !strings.Contains(rec.Body.String(), `"code":"access_changed"`) {
		t.Fatalf("stale result missing safe recovery, status %d", rec.Code)
	}
	if err := c.mcpRecheck(t.Context(), e.service, a); !errors.Is(err, mcp.ErrAccessChanged) {
		t.Fatal("repeating the check failed to detect changed authority")
	}
}

func visibilityAccess(t *testing.T, e *exchangeRig, token string) identity.DelegatedAccess {
	t.Helper()
	a, err := e.service.Access(t.Context(), token)
	if err != nil {
		t.Fatal("credential did not yield a current grant")
	}
	return a
}

func TestMCPVisibilityRoleOnly(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	user := w.ids["walt"]
	public := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Visible", "VIS")
	if tag, err := w.pool.Exec(pgtest.Soon(t), "UPDATE projects SET network=0 WHERE id=$1", w.web); err != nil || tag.RowsAffected() != 1 {
		t.Fatal("prepare private project")
	}
	setRole := func(role int) int64 {
		var epoch int64
		if err := w.pool.QueryRow(pgtest.Soon(t), "UPDATE workspace_members SET role=$1 WHERE workspace_id=$2 AND member_id=$3 AND deleted_at IS NULL RETURNING membership_epoch", role, w.acme, user).Scan(&epoch); err != nil {
			t.Fatal("workspace role fixture")
		}
		return epoch
	}
	before := setRole(20)
	var joined bool
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT EXISTS (SELECT 1 FROM project_members WHERE project_id=$1 AND member_id=$2)", w.web, user).Scan(&joined); err != nil || joined {
		t.Fatal("user must have no private project membership")
	}
	all := e.readToken(t, user, w.acme)
	other := e.readToken(t, user, w.acme, public)
	a := visibilityAccess(t, e, all)
	b := visibilityAccess(t, e, other)
	if len(a.Projects) != 2 || len(b.Projects) != 1 || b.Projects[0].ProjectID != public || a.Grant.ConnectionID == b.Grant.ConnectionID {
		t.Fatal("initial connection scopes")
	}
	for _, project := range a.Projects {
		if slices.Contains(project.Rights, "R.issue") || !slices.Contains(project.Rights, "R.project") {
			t.Fatal("metadata visibility conferred work-item access or lost project read")
		}
	}
	verifyMCPRelease(t, e, a, func() {
		if after := setRole(15); after != before {
			t.Fatal("role-only change unexpectedly advanced epoch")
		}
	}, false)
	if err := (composition{}).mcpRecheck(t.Context(), e.service, b); err != nil {
		t.Fatal("independent public connection was affected")
	}
	latest := visibilityAccess(t, e, all)
	if len(latest.Projects) != 1 || latest.Projects[0].ProjectID != public || latest.Grant.MembershipEpoch != before {
		t.Fatal("demotion retained a private project or lost the public project")
	}
	for _, version := range []string{"2026-07-28", "2025-11-25"} {
		result, _, bad := mcpToolHTTP(t, e.router, other, version, "get_context", nil)
		data, ok := result["data"].(map[string]any)
		if bad || !ok || data["project_count"] != float64(1) {
			t.Fatal("independent connection unable to read authorized public project")
		}
	}
}

func TestMCPVisibilityProjectAndRevocation(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	token := e.readToken(t, w.ids["alice"], w.acme, w.web)
	other := e.readToken(t, w.ids["alice"], w.acme, w.web)
	for _, stmt := range []string{
		"UPDATE projects SET identifier='FRESH' WHERE id=$1",
		"UPDATE projects SET timezone='Pacific/Honolulu' WHERE id=$1",
		"UPDATE projects SET name='Renamed' WHERE id=$1",
	} {
		a := visibilityAccess(t, e, token)
		verifyMCPRelease(t, e, a, func() {
			if tag, err := w.pool.Exec(pgtest.Soon(t), stmt, w.web); err != nil || tag.RowsAffected() != 1 {
				t.Fatal("metadata fixture update")
			}
		}, false)
	}
	a, b := visibilityAccess(t, e, token), visibilityAccess(t, e, other)
	verifyMCPRelease(t, e, a, func() {
		if w := e.post("revoke", url.Values{"token": {token}, "client_id": {"public"}}, ""); w.Code != 200 {
			t.Fatal("revoke failed")
		}
	}, true)
	if _, err := e.service.Access(t.Context(), token); err == nil {
		t.Fatal("revoked token remained valid")
	}
	if err := (composition{}).mcpRecheck(t.Context(), e.service, b); err != nil {
		t.Fatal("independent connection was revoked")
	}
}
