package identity

import (
	"context"
	"net/http"
	"uuid"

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
	ConnectionTool   = app.ConnectionTool
	DelegationAudit  = app.DelegationAudit
	ApprovalPort     = app.ApprovalPort
	ApprovalRecord   = app.ApprovalRecord
	ApprovalSubject  = app.ApprovalSubject
)

type DelegationConfig struct {
	Issuer  string
	Enabled bool
	Clients *Clients
	Targets ConsentTargets
	Audit   DelegationAudit
	Reviews ApprovalPort
}

func (m *Module) Delegations() *Delegations { return m.delegations }

func IsInvalidGrant(err error) bool { return app.IsInvalidGrant(err) }

type Protocol struct {
	Clients                  *Clients
	Authorize, Token, Revoke http.Handler
}

func (m *Module) Protocol() Protocol {
	s := m.Delegations()
	return Protocol{Clients: m.clients, Authorize: delegation.Authorize(s), Token: delegation.Token(s), Revoke: delegation.Revoke(s)}
}

func SpendWorkspaceCreation(ctx context.Context, grant, operation uuid.UUID) error {
	return app.SpendWorkspaceCreation(ctx, grant, operation)
}
