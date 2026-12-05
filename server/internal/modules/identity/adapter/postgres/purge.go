package postgresadapter

import (
	"context"
	"fmt"
	"math"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

// PurgeAPITokens commits one batch on the pool, independently of any request
// transaction in ctx. A failed statement returns no committed IDs.
func (s *Store) PurgeAPITokens(ctx context.Context, b purge.Batch) (purge.Page, error) {
	if b.Limit < 1 || b.Limit > math.MaxInt32 {
		return purge.Page{After: b.After}, fmt.Errorf("purge batch must be from 1 to 2147483647, got %d", b.Limit)
	}
	row, err := gen.New(s.pool).PurgeAPITokens(ctx, gen.PurgeAPITokensParams{Cutoff: &b.Cutoff, AfterID: b.After, BatchLimit: int32(b.Limit)})
	if err != nil {
		return purge.Page{After: b.After}, fmt.Errorf("purge API tokens: %w", err)
	}
	return purge.Page{Scanned: int(row.Scanned), Deleted: int(row.Deleted), After: row.AfterID}, nil
}
