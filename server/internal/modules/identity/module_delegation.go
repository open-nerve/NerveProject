package identity

import (
	"context"
	"net/http"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/delegation"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
)

type (
	ConsentChoice    = app.ConsentChoice
	Delegations      = app.Delegations
	DelegatedAccess  = app.DelegatedAccess
	ConsentTargets   = app.ConsentTargets
	ConsentWorkspace = app.ConsentWorkspace
	ConsentProject   = app.ConsentProject
	ConsentRight     = app.ConsentRight
	DelegationAudit  = app.DelegationAudit
)

type DelegationConfig struct {
	Issuer  string
	Enabled bool
	Clients *Clients
	Targets ConsentTargets
	Audit   DelegationAudit
}

func (m *Module) Delegations() *Delegations { return m.delegations }

type Protocol struct {
	Clients                  *Clients
	Authorize, Token, Revoke http.Handler
}

func (m *Module) Protocol() Protocol {
	s := m.Delegations()
	return Protocol{Clients: m.clients, Authorize: delegation.Authorize(s), Token: delegation.Token(s), Revoke: delegation.Revoke(s)}
}

func WithBrowser(ctx context.Context, raw string) context.Context {
	return app.WithBrowser(ctx, raw)
}
