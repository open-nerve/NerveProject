// Package postgresadapter is the audit module's repository adapter: sqlc
// queries (queries/, generated into gen/) on the pool. No statement of the
// call log runs in a business transaction: the writer writes its batches on
// contexts of its own, and the reads and the expiry are statements alone
// (M8 P3a spec §2.4, R5).
package postgresadapter

import (
	"context"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/audit/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

// Store implements the call log's ports of app: the writer's CallStore and
// the reads' CallLog (calls.go), and the expiry bootstrap's
// cleanup.expire_logs runs (ExpireLogs).
type Store struct {
	q    *gen.Queries
	pool *pgxpool.Pool
}

var (
	_ app.CallStore = (*Store)(nil)
	_ app.CallLog   = (*Store)(nil)
)

// New returns the store over pool: on it alone, whatever transaction the
// context of a call may carry.
func New(pool *pgxpool.Pool) *Store {
	return &Store{pool: pool, q: gen.New(postgres.DB(context.Background(), pool))}
}

// Authorization events belong to the decision's transaction. API access
// logs continue to use the independent writer and pool.
func (s *Store) RecordDelegation(ctx context.Context, user, connection uuid.UUID, event string, now time.Time, request *uuid.UUID) error {
	return gen.New(postgres.DB(ctx, s.pool)).RecordDelegation(ctx, gen.RecordDelegationParams{ID: uuid.NewV7(), ActorID: user, ConnectionID: connection, Event: event, CreatedAt: now, RequestID: request})
}
