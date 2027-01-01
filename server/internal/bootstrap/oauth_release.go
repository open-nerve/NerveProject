//go:build !mcpfixture

package bootstrap

import (
	"context"
	"net/http"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func fixtureRight(string) bool { return false }

func (c composition) authorizedResource(s *identity.Delegations) func(http.ResponseWriter, *http.Request, identity.DelegatedAccess) {
	invoke := func(ctx context.Context, a identity.DelegatedAccess, req mcp.ToolRequest) (mcp.ToolReply, error) {
		return c.mcpTools(ctx, s, a, req)
	}
	return c.protocolHandler(invoke, func(ctx context.Context, a identity.DelegatedAccess) error { return c.mcpRecheck(ctx, s, a) })
}
