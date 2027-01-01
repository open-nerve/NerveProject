package bootstrap

import (
	"encoding/json"
	"log/slog"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestMCPAdminHistoryWithoutStatistics(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	api := e.prepare(t).Protocol()
	w, c := e.world, e.composition
	c.live.audit = audit.New(audit.Deps{Retention: 30 * 24 * time.Hour, Ports: c.audit, Clock: c.businessClock, Logger: slog.New(slog.DiscardHandler)})
	if _, err := w.pool.Exec(t.Context(), "ALTER TABLE mcp_calls ADD CONSTRAINT simulated_failure CHECK (false) NOT VALID"); err != nil {
		t.Fatal(err)
	}
	router := httpserver.NewRouter(c.logger)
	mountOAuth(router, c, api.Clients, api.Authorize, api.Token, api.Revoke, c.resource(e.service))
	e.router = router
	admin := e.delegateIssues(t, "alice", nil)
	other := e.delegateIssues(t, "alice", nil)
	const marker = "private-request-sentinel"
	args := memberArgs(t, admin, "WEB", "bob", "set_role", "guest", marker)
	execute, ctx, id, _ := admin.approveAs(t, "manage_members", args)
	// Discard the entire reply. No buffered HTTP statistics can be written.
	if w := mcpToolRequest(t, router, admin.token, "2026-07-28", "continue_operation", execute); w.Code != 200 {
		t.Fatal("lost response test did not reach the application")
	}
	c.live.audit.Stop(ctx)
	if len(queryIDs(t, w.pool, "SELECT request_id FROM mcp_calls")) != 0 {
		t.Fatal("statistics fault not injected")
	}
	for _, tool := range []string{"get_operation", "continue_operation", "manage_members"} {
		in := execute
		if tool == "manage_members" {
			in = args
		}
		result := admin.tool(t, tool, in, "ok")
		if result["replayed"] != true || result["committed_steps"] != float64(1) {
			t.Fatal("replayed a mutation after losing the response")
		}
	}
	other.tool(t, "get_operation", execute, "failed")
	expectAdminRole(t, w, w.web, "bob", shared.RoleGuest, true, 1)
	var linked int
	if err := w.pool.QueryRow(ctx, `SELECT count(*) FROM mcp_operation_events e
   JOIN mcp_operations o ON o.id=e.operation_id AND o.plan_digest=e.plan_digest AND o.grant_id=e.grant_id AND o.grant_version=e.grant_version
   JOIN mcp_operation_steps s ON s.operation_id=o.id AND s.step+1=e.step AND s.xmin=e.xmin
   JOIN project_members p ON p.id=ANY(s.resource_ids) AND p.xmin=e.xmin
   WHERE o.id=$1 AND e.kind='step' AND e.event='ok'`, id).Scan(&linked); err != nil || linked != 1 {
		t.Fatal("receipt not atomic with native write", err)
	}
	connection := memberQuery(t, admin).Connection
	live, csrf, err := admin.service.Connection(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	if err := admin.service.Disconnect(ctx, connection, live.Version, csrf); err != nil {
		t.Fatal(err)
	}
	if w := mcpToolRequest(t, router, admin.token, "2026-07-28", "get_operation", execute); w.Code != 401 {
		t.Fatal("old connection can see a receipt")
	}
	path := "/api/v0/me/connection-history?connection_id=" + connection.String()
	w.send(t, "wanda", "GET", path, "", 403)
	pat := createPAT(t, w.contract, w.base, w.tokens["alice"])
	for _, candidate := range []struct {
		token  string
		status int
	}{{pat.Token, 403}, {other.token, 401}} {
		req := newRequest(t, "GET", w.base+path, candidate.token, nil)
		res, _ := send(t, req)
		if res.StatusCode != candidate.status {
			t.Fatal("non-session obtained history", res.StatusCode)
		}
	}
	assertHistory := func() {
		raw := w.send(t, "alice", "GET", path, "", 200)
		var page struct {
			Data []struct {
				Connection  uuid.UUID `json:"connection_id"`
				Kind, Event string
			}
		}
		if json.Unmarshal([]byte(raw), &page) != nil {
			t.Fatal("invalid history page")
		}
		for _, value := range []string{admin.token, other.token, csrf, marker, "@", "summary", "plan_digest", "resource_ids", "client_id"} {
			if strings.Contains(raw, value) {
				t.Fatal("private content in timeline")
			}
		}
		events := map[string]int{}
		for _, row := range page.Data {
			if row.Connection != connection || row.Kind == "call" {
				t.Fatal("foreign connection or missing-statistic reconstruction")
			}
			events[row.Kind+"."+row.Event]++
		}
		for _, key := range []string{"approval.approved", "step.ok", "settlement.ok", "delegation.disconnect"} {
			if events[key] != 1 {
				t.Fatal("wrong reconciliation count", key, events[key])
			}
		}
	}
	assertHistory()
	// The shorter operation lifetime is independent of the owner's timeline.
	recovery := mcp.NewOperationRecovery(w.pool, c.tx.jobs, operationAudit(c.audit))
	if _, err := recovery.Cleanup(ctx, e.clock.Now().Add(8*24*time.Hour), 100); err != nil {
		t.Fatal(err)
	}
	if len(queryIDs(t, w.pool, "SELECT id FROM mcp_operations WHERE id=$1", id)) != 0 {
		t.Fatal("operation was not retired")
	}
	assertHistory()
	if _, err := c.audit.Logs.ExpireLogs(ctx, e.clock.Now().Add(31*24*time.Hour), 1000); err != nil {
		t.Fatal(err)
	}
	w.send(t, "alice", "GET", path, "", 403)
}

func TestMCPAdminHistoryWriterRollback(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	op, _, id, _ := d.approveAs(t, "manage_members", memberArgs(t, d, "WEB", "bob", "remove", "", "fail-receipt"))
	if _, err := e.world.pool.Exec(t.Context(), "ALTER TABLE mcp_operation_events ADD CONSTRAINT no_receipts CHECK (kind<>'step') NOT VALID"); err != nil {
		t.Fatal(err)
	}
	// The business transaction has rolled back. P4 permits a retry on
	// this same intent only, and reports zero confirmed steps.
	report := d.tool(t, "continue_operation", op, "prepared")
	if report["committed_steps"] != float64(0) {
		t.Fatal("failed receipt falsely confirmed")
	}
	expectAdminRole(t, e.world, e.world.web, "bob", shared.RoleMember, true, 1)
	if len(queryIDs(t, e.world.pool, "SELECT operation_id FROM mcp_operation_steps WHERE operation_id=$1 AND committed_at IS NOT NULL", id)) != 0 {
		t.Fatal("a failed event left a committed step")
	}
}
