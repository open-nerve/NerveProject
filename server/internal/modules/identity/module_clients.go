package identity

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/delegation"
	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/outbound"
)

type Clients = app.RegisteredClients
type RegisteredClient = app.RegisteredClient
type ClientRegistry = app.ClientRegistry

// ReconcileClients runs only during server startup, after migration.
func (m *Module) ReconcileClients(ctx context.Context) error {
	return m.delegations.ReconcileClients(ctx, m.clients, m.clientBindings)
}

// NewClients needs no registration file, outbound stack or database when disabled.
func NewClients(cfg config.MCPConfig, pool *pgxpool.Pool, now func() time.Time) (*Clients, error) {
	p := app.ClientPolicy{Now: now}
	if !cfg.Enabled {
		if cfg.PublicURL == "" {
			return app.NewRegisteredClients(p)
		}
		return app.RevocationClients(func() (*Clients, error) {
			return configuredClients(cfg, pool, now)
		}), nil
	}
	return configuredClients(cfg, pool, now)
}

func configuredClients(cfg config.MCPConfig, pool *pgxpool.Pool, now func() time.Time) (*Clients, error) {
	p := app.ClientPolicy{Now: now}
	configured, err := delegation.LoadConfiguredClients(cfg.ClientsFile)
	if err != nil {
		return nil, errors.New("could not load mcp.clients_file")
	}
	p.Configured = configured
	if cfg.CIMD {
		client, err := outbound.New(outbound.Options{UserAgent: "Nerve-Client-Metadata"})
		if err != nil {
			return nil, errors.New("could not configure MCP client metadata policy")
		}
		p.LoadDocument = delegation.DocumentLoader(clientDocuments{Client: client})
	}
	if len(cfg.DCRRedirectURIs) > 0 {
		if pool == nil {
			return nil, errors.New("dynamic client registration requires storage")
		}
		p.Store = postgresadapter.New(pool)
		p.DCRRedirectURIs = cfg.DCRRedirectURIs
	}
	return app.NewRegisteredClients(p)
}

func Challenge(w http.ResponseWriter, publicURL string)    { delegation.Challenge(w, publicURL) }
func InvalidToken(w http.ResponseWriter, publicURL string) { delegation.InvalidToken(w, publicURL) }

func RegisterClient(clients *Clients) http.Handler { return delegation.RegisterClient(clients) }

func Discovery(publicURL string, cimd, dcr bool) http.Handler {
	return delegation.Discovery(publicURL, cimd, dcr)
}
