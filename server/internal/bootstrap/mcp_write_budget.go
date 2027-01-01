package bootstrap

import (
	"crypto/sha256"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
)

type mcpStepAllowance func(mcp.Binding, mcp.NativeStep) time.Duration

// Construct once per app. Requests and delegated native attempts have
// independent allowances. A compound request spends one request unit and
// a unit per actual attempt; a replay never reaches this second gate.
func newMCPStepAllowance(l *ratelimit.Limiter, cfg config.Config) mcpStepAllowance {
	if !cfg.MCP.Enabled {
		return nil
	}
	quota := cfg.RateLimit.Authenticated
	user := bucket(l, "mcp_write_user", quota)
	client := bucket(l, "mcp_write_client", quota)
	grant := bucket(l, "mcp_write_grant", quota)
	connection := bucket(l, "mcp_write_connection", quota)
	target := bucket(l, "mcp_write_target", quota)
	return func(b mcp.Binding, s mcp.NativeStep) time.Duration {
		digest := sha256.Sum256([]byte(b.Client))
		checks := []ratelimit.Check{
			{Bucket: user, Key: b.User.String()},
			{Bucket: client, Key: string(digest[:])},
			{Bucket: grant, Key: b.Grant.String()},
			{Bucket: connection, Key: b.Connection.String()},
		}
		// Use the server-resolved identities frozen in the plan. A native
		// collection is one attempt, charging every distinct named target.
		prefix := ""
		if s.Right == "A.create_workspace" || strings.HasPrefix(s.Right, "N.") {
			// The creation sentinel and a workspace's per-person settings
			// are not shared write targets.
			prefix = b.User.String() + "/"
		}
		seen := map[uuid.UUID]bool{}
		add := func(id uuid.UUID) {
			if id != uuid.Nil() && !seen[id] {
				seen[id] = true
				checks = append(checks, ratelimit.Check{Bucket: target, Key: prefix + id.String()})
			}
		}
		add(s.Issue)
		add(s.Resource)
		add(s.Parent)
		for _, id := range s.Targets {
			add(id)
		}
		if len(seen) == 0 {
			add(s.Project)
		}
		if len(seen) == 0 {
			add(b.Workspace)
		}
		_, retry := l.AllowAll(checks...)
		return retry
	}
}

func (g operationGuard) AdmitStep(b mcp.Binding, s mcp.NativeStep) time.Duration {
	if g.c.stepAllowance == nil {
		return time.Minute
	}
	return g.c.stepAllowance(b, s)
}
