package bootstrap

import (
	"context"
	"net/http"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/buildinfo"
)

type toolInvocation func(context.Context, identity.DelegatedAccess, mcp.ToolRequest) (mcp.ToolReply, error)
type beforeRelease func(context.Context, identity.DelegatedAccess) error

func (c composition) protocolHandler(invoke toolInvocation, recheck beforeRelease) func(http.ResponseWriter, *http.Request, identity.DelegatedAccess) {
	allow := c.mcpAllowance()
	catalog := mcp.Contracts{}.Released()
	p := &mcp.Protocol{Origin: c.cfg.MCP.PublicURL, Version: buildinfo.Get().Version, Inflight: make(chan struct{}, max(1, c.cfg.Database.MaxConns))}
	return func(w http.ResponseWriter, r *http.Request, a identity.DelegatedAccess) {
		start := time.Now()
		report := mcp.Report{Outcome: "internal_error", Code: "-32603", Status: 500}
		if gate, ok := w.(*mcpAdmission); ok {
			start = gate.started
			gate.refund()
		}
		if c.live.audit != nil {
			defer func() {
				c.live.audit.RecordMCP(mcpCall(r.Context(), catalog, a, report, c.businessClock.Now(), time.Since(start)))
			}()
		}
		if retry := allow(a); retry > 0 {
			report = mcpLimited(w, retry)
			return
		}
		release := a
		report = p.Serve(w, r, mcp.Session{GrantID: a.Grant.ID, Language: a.Language,
			Invoke: func(ctx context.Context, req mcp.ToolRequest) (mcp.ToolReply, error) {
				return invoke(context.WithValue(ctx, receiptScopeKey{}, &release), a, req)
			},
			Recheck: func(ctx context.Context) error {
				return recheck(ctx, release)
			},
		})
	}
}
