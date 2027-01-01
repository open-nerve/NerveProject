//go:build !mcpfixture

package bootstrap

import (
	"context"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"net/http"
)

func fixtureRight(string) bool { return false }

func (c composition) authorizedResource(s *identity.Delegations) func(http.ResponseWriter, *http.Request, identity.DelegatedAccess) {
	return c.protocolHandler(c.mcpTools, func(ctx context.Context, a identity.DelegatedAccess) error { return c.mcpRecheck(ctx, s, a) })
}
