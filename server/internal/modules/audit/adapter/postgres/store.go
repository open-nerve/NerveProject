// Package postgresadapter is the audit module's repository adapter: sqlc
// queries (queries/, generated into gen/) on the pool. No statement of the
// call log runs in a business transaction: the writer writes its batches on
// contexts of its own, and the reads and the expiry are statements alone
// (M8 P3a spec §2.4, R5).
package postgresadapter

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/audit/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

// Store implements the call log's ports of app: the writer's CallStore and
// the reads' CallLog (calls.go), and the expiry bootstrap's
// cleanup.expire_logs runs (ExpireLogs).
type Store struct{ q *gen.Queries }

var (
	_ app.CallStore = (*Store)(nil)
	_ app.CallLog   = (*Store)(nil)
)

// New returns the store over pool: on it alone, whatever transaction the
// context of a call may carry.
func New(pool *pgxpool.Pool) *Store {
	return &Store{q: gen.New(postgres.DB(context.Background(), pool))}
}
