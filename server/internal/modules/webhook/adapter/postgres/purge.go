package postgresadapter

import (
	"context"
	"fmt"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

// PurgeWebhooks commits one bounded page of the webhooks' 60-day purge
// (purge.sql, M8 P2b spec §2.7) on the pool, so it commits independently of
// any caller's transaction.
func (s *Store) PurgeWebhooks(ctx context.Context, b purge.Batch) (purge.Page, error) {
	limit, err := batchOf(b.Limit)
	if err != nil {
		return purge.Page{After: b.After}, fmt.Errorf("purge webhooks: %w", err)
	}
	row, err := gen.New(s.pool).PurgeWebhooks(ctx, gen.PurgeWebhooksParams{Cutoff: &b.Cutoff, AfterID: b.After, BatchLimit: limit})
	if err != nil {
		return purge.Page{After: b.After}, fmt.Errorf("purge webhooks: %w", err)
	}
	return purge.Page{Scanned: int(row.Scanned), Deleted: int(row.Deleted), After: row.AfterID}, nil
}
