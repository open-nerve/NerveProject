package bootstrap

import (
	"context"
	"net/http"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/buildinfo"
)

type toolInvocation func(context.Context, identity.DelegatedAccess, mcp.ToolRequest) (mcp.ToolReply, error)
type beforeRelease func(context.Context, identity.DelegatedAccess) error

func (c composition) protocolHandler(invoke toolInvocation, recheck beforeRelease) func(http.ResponseWriter, *http.Request, identity.DelegatedAccess) {
	p := &mcp.Protocol{Origin: c.cfg.MCP.PublicURL, Version: buildinfo.Get().Version}
	return func(w http.ResponseWriter, r *http.Request, a identity.DelegatedAccess) {
		p.Serve(w, r, mcp.Session{GrantID: a.Grant.ID,
			Invoke:  func(ctx context.Context, req mcp.ToolRequest) (mcp.ToolReply, error) { return invoke(ctx, a, req) },
			Recheck: func(ctx context.Context) error { return recheck(ctx, a) },
		})
	}
}
