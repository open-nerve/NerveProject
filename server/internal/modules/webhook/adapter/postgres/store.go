// Package postgresadapter is the webhook module's repository adapter: sqlc
// queries (queries/, generated into gen/) over the transaction that the
// context carries, or the pool.
package postgresadapter

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

// Store implements the webhook repository ports of app, which app keeps
// apart: the use cases' Store and the workspace deletion's ForgetStore (M8
// P2b spec §2.7–§2.9); the deliveries' ActiveHooks, DeliveryStore and
// DeliveryLogs (deliveries.go, M8 P2c spec §2.7); and the chains of pending
// deliveries, a port to each that keeps them (chains.go, M8 P2d spec §2.5).
type Store struct{ pool *pgxpool.Pool }

var (
	_ app.Store          = (*Store)(nil)
	_ app.ForgetStore    = (*Store)(nil)
	_ app.DeliveryChains = (*Store)(nil)
	_ app.PingChains     = (*Store)(nil)
	_ app.RelinkChains   = (*Store)(nil)
	_ app.DrainStore     = (*Store)(nil)
)

// New returns the store over pool.
func New(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

// queries runs in the context's transaction when there is one.
func (s *Store) queries(ctx context.Context) *gen.Queries {
	return gen.New(postgres.DB(ctx, s.pool))
}
