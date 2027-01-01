package bootstrap

import (
	"errors"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestMCPWriteStepBudget(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	e.cfg.RateLimit.Authenticated = config.BucketConfig{PerMinute: 1, Burst: 1}
	now := time.Now()
	e.composition.stepAllowance = newMCPStepAllowance(ratelimit.New(func() time.Time { return now }), e.cfg)
	w := e.world
	issue := w.newWorkItem(t)
	token := e.issuedToken(t, w.ids["alice"], w.acme, "nerve.delegate", false)
	acc, err := e.service.Access(t.Context(), token)
	if err != nil {
		t.Fatal(err)
	}
	ctx := shared.WithActor(t.Context(), acc.Actor())
	call := func(tool string, args map[string]any, status string) mcp.Answer {
		t.Helper()
		c := e.composition
		q, err := c.toolQuery(acc)
		if err != nil {
			t.Fatal(err)
		}
		q.Tool, q.Args = tool, args
		q, _, ok := q.Bind()
		if !ok {
			t.Fatal("invalid binding", tool)
		}
		out, err := c.runOperation(ctx, e.service, acc, q)
		if err != nil || out.Status != status {
			t.Fatal(tool, err, out.Status, out.Code)
		}
		return out
	}
	input := map[string]any{"issue": "WEB-1", "changes": map[string]any{"title": "step-budget"}, "comment": "once", "request_key": "two-steps"}
	a := call("update_issue", input, "partial")
	if !a.Written || a.Code != "rate_limited" || a.Next == nil || a.Next.Tool != "continue_operation" || a.Data["committed_steps"] != 1 || a.Data["retry_after_seconds"] != 60 {
		t.Fatal("missing bounded continuation", a.Code)
	}
	ref := a.Next.Arguments
	check := func(n int) {
		t.Helper()
		var title string
		var count int
		if err := w.pool.QueryRow(ctx, "SELECT name,(SELECT count(*) FROM issue_comments WHERE issue_id=i.id) FROM issues i WHERE id=$1", issue).Scan(&title, &count); err != nil || title != "step-budget" || n != count {
			t.Fatal("unexpected native state", err, count)
		}
	}
	check(0)
	if x := call("continue_operation", ref, "partial"); x.Written || x.Code != "rate_limited" {
		t.Fatal("premature retry")
	}
	if x := call("create_issue", map[string]any{"project": "WEB", "title": "held", "request_key": "held"}, "prepared"); x.Code != "rate_limited" || x.Written {
		t.Fatal("denied before first attempt")
	}
	check(0)
	// Simulate a refilled window. A replay must not spend this unit.
	now = now.Add(time.Minute)
	if call("update_issue", input, "partial").Written {
		t.Fatal("implicit retry")
	}
	if x := call("continue_operation", ref, "ok"); !x.Written || x.Data["committed_steps"] != 2 {
		t.Fatal("missing receipt")
	}
	if call("continue_operation", ref, "ok").Written {
		t.Fatal("replayed committed step")
	}
	check(1)
}

func TestMCPHandoffBatchBudget(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	e.cfg.RateLimit.Authenticated = config.BucketConfig{PerMinute: 1, Burst: 1}
	e.restart(t)
	w := e.world
	seedInbox(t, e, "all", 1001, w.web)
	token := e.issuedToken(t, w.ids["alice"], w.acme, "nerve.delegate", false)
	a, _, _ := mcpToolHTTP(t, e.router, token, "2026-07-28", "update_notifications", map[string]any{"action": "read", "explicit_all": true, "kind": "all", "request_key": "budget"})
	if a["status"] != "approval_required" {
		t.Fatal("missing approval")
	}
	ctx, id, key := approveNotificationIntent(t, e, a)
	denied := e.composition
	denied.stepAllowance = func(mcp.Binding, mcp.NativeStep) time.Duration { return time.Second }
	e.service.Handoffs = denied
	var problem *shared.Error
	if _, err := e.service.HandoffApproval(ctx, id, key, identity.HandoffInput{}); !errors.As(err, &problem) || problem.Kind != shared.KindRateLimited || queryInboxEffect(t, e) != 0 {
		t.Fatal("denied browser action wrote rows", err)
	}
	e.service.Handoffs = e.composition
	result, err := e.service.HandoffApproval(ctx, id, key, identity.HandoffInput{})
	if err != nil || result.Status != "partial" || len(result.Notifications) != 1 || result.Notifications[0].Marked != 1000 || queryInboxEffect(t, e) != 1000 {
		t.Fatal("batch not bounded", err, result.Status, queryInboxEffect(t, e))
	}
}

func TestMCPWriteDimensionBudgets(t *testing.T) {
	t.Parallel()
	binding := func() mcp.Binding {
		return mcp.Binding{User: uuid.NewV7(), Grant: uuid.NewV7(), Connection: uuid.NewV7(), Workspace: uuid.NewV7(), Client: uuid.NewV7().String()}
	}
	cfg := config.Config{MCP: config.MCPConfig{Enabled: true}, RateLimit: config.RateLimitConfig{Authenticated: config.BucketConfig{PerMinute: 1, Burst: 1}}}
	for _, name := range []string{"client", "user", "grant", "connection", "issue", "resource", "parent", "target", "project", "workspace"} {
		t.Run(name, func(t *testing.T) {
			now := time.Now()
			allow := newMCPStepAllowance(ratelimit.New(func() time.Time { return now }), cfg)
			a, b := binding(), binding()
			target := uuid.NewV7()
			s := mcp.NativeStep{Issue: uuid.NewV7(), Resource: uuid.NewV7(), Parent: uuid.NewV7(), Targets: []uuid.UUID{target, target}}
			other := mcp.NativeStep{Issue: uuid.NewV7()}
			switch name {
			case "user":
				b.User = a.User
			case "connection":
				b.Connection = a.Connection
			case "grant":
				b.Grant = a.Grant
			case "client":
				b.Client = a.Client
			case "issue":
				other.Resource = s.Issue
			case "resource":
				other.Issue = s.Resource
			case "parent":
				other.Issue = s.Parent
			case "target":
				other.Issue = target
			case "project":
				s = mcp.NativeStep{Project: uuid.NewV7()}
				other = s
			case "workspace":
				s = mcp.NativeStep{}
				other = s
				b.Workspace = a.Workspace
			}
			if allow(a, s) != 0 || allow(b, other) != time.Minute {
				t.Fatal("shared dimension bypassed")
			}
			now = now.Add(time.Minute)
			if allow(b, other) != 0 {
				t.Fatal("duplicate charge or no refill")
			}
		})
	}
	a, b := binding(), binding()
	active := newMCPStepAllowance(ratelimit.New(time.Now), cfg)
	common := mcp.NativeStep{Issue: uuid.NewV7()}
	if active(a, common) != 0 || active(b, common) == 0 || active(b, mcp.NativeStep{Issue: uuid.NewV7()}) != 0 {
		t.Fatal("target rejection drained unrelated quotas")
	}
}

// A private inbox and a prospective workspace have no shared resource ID.
// One person cannot exhaust another person's target tokens.
func TestMCPPrivateStepBudget(t *testing.T) {
	t.Parallel()
	cfg := config.Config{MCP: config.MCPConfig{Enabled: true}, RateLimit: config.RateLimitConfig{Authenticated: config.BucketConfig{PerMinute: 1, Burst: 1}}}
	ws := uuid.NewV7()
	for _, right := range []string{"A.create_workspace", "N.mark_all", "N.preferences"} {
		allow := newMCPStepAllowance(ratelimit.New(time.Now), cfg)
		for range 2 {
			b := mcp.Binding{User: uuid.NewV7(), Grant: uuid.NewV7(), Connection: uuid.NewV7(), Workspace: ws, Client: uuid.NewV7().String()}
			if allow(b, mcp.NativeStep{Workspace: ws, Right: right}) != 0 {
				t.Error("shared private target", right)
			}
		}
	}
}
