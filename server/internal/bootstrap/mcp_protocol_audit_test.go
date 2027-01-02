package bootstrap

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

func TestMCPUsageTimeline(t *testing.T) {
	t.Parallel()
	pool := openPool(t, pgtest.NewDatabase(t))
	c := budgetConfig()
	c.cfg.RateLimit.Authenticated = config.BucketConfig{Burst: 6, PerMinute: 1}
	c.businessClock.Base = clock.System{}
	c.live.audit = audit.New(audit.Deps{Retention: c.cfg.Audit.Retention, Ports: audit.Provide(pool), Clock: c.businessClock, Logger: slog.New(slog.DiscardHandler)})
	a := mcpBudgetSession()
	a.Grant.WorkspaceID = uuid.NewV7()
	const marker = "private-marker"
	a.Grant.ClientID = "https://client.example/" + marker
	target := uuid.NewV7()
	resources := []uuid.UUID{target}
	var n int
	h := budgetOrigin(t, c, func() identity.DelegatedAccess { return a }, func(_ context.Context, _ identity.DelegatedAccess, q mcp.ToolRequest) (mcp.ToolReply, error) {
		if q.Name != "get_context" {
			return mcp.ToolReply{}, mcp.ErrUnknownTool
		}
		n++
		reply := mcp.ToolReply{Text: marker, Structured: map[string]any{"private": marker}, Branch: "access", Right: "C.context", References: resources}
		switch n {
		case 2:
			return reply, context.Canceled
		case 3:
			return reply, context.DeadlineExceeded
		case 4:
			return reply, errors.New(marker)
		case 5:
			reply.IsError = true
			reply.Code = "not_found"
		}
		return reply, nil
	})
	body := strings.ReplaceAll(oldCall, "result", marker)
	body = strings.ReplaceAll(body, `"arguments":{}`, `"arguments":{"query":"private-marker"}`)
	post := func() int { return mcpPost(t, h, body, "2025-11-25", "", "", "X-Request-Id", marker).Code }
	if post() != 200 {
		t.Fatal("success not delivered")
	}
	resources[0] = uuid.NewV7()
	_ = post()
	if post() != 504 || post() != 500 || post() != 200 {
		t.Fatal("error path status")
	}
	if r := mcpPost(t, h, strings.ReplaceAll(body, "get_context", marker), "2025-11-25", "", ""); r.Code != 400 {
		t.Fatal("unknown tool accepted")
	}
	if post() != 429 {
		t.Fatal("expected limited call")
	}
	c.live.audit.Stop(t.Context())
	rows, err := pool.Query(t.Context(), `SELECT outcome,status,branch,tool,required_right,steps,cardinality(resource_ids),resource_ids[1]=$1,
 actor_id=$2 AND workspace_id=$3 AND grant_id=$4 AND connection_id=$5 AND grant_version=1 AND length(client_digest)=64,
 strpos(row_to_json(m)::text,$6)=0 FROM mcp_calls m`, target, a.Grant.UserID, a.Grant.WorkspaceID, a.Grant.ID, a.Grant.ConnectionID, marker)
	if err != nil {
		t.Fatal("MCP statistics query failed")
	}
	defer rows.Close()
	wanted := map[string]int{"ok": 200, "cancelled": 499, "timeout": 504, "internal_error": 500, "tool_error": 200, "protocol_error": 400, "rate_limited": 429}
	for rows.Next() {
		var outcome, branch, tool, right string
		var status, steps, count int
		var owner, clean bool
		var correct *bool
		if err := rows.Scan(&outcome, &status, &branch, &tool, &right, &steps, &count, &correct, &owner, &clean); err != nil {
			t.Fatal("MCP statistics read failed")
		}
		if !owner || !clean || wanted[outcome] != status {
			t.Fatal("unsafe or inaccurate statistic")
		}
		if outcome == "ok" {
			if count != 1 || correct == nil || !*correct || branch != "access" || tool != "get_context" || right != "C.context" || steps != 1 {
				t.Fatal("missing successful call binding")
			}
		} else if count != 0 {
			t.Fatal("resource IDs retained after failed delivery")
		}
		delete(wanted, outcome)
	}
	if rows.Err() != nil || len(wanted) > 0 {
		t.Fatalf("missing statistics for %d outcomes", len(wanted))
	}
}

func TestMCPAuditRegistryBoundary(t *testing.T) {
	t.Parallel()
	catalog := mcp.Contracts{}.Released()
	report := mcp.Report{Tool: "get_context", Branch: "unrecognized", Right: "C.context", References: []uuid.UUID{uuid.NewV7()}}
	rec := mcpCall(t.Context(), catalog, mcpBudgetSession(), report, time.Now(), time.Second)
	if rec.Tool != "" || rec.Branch != "" || rec.RequiredRight != "" || len(rec.ResourceIDs) > 0 {
		t.Fatal("stored a caller-selected tool or branch")
	}
}
