package postgresadapter

import (
	"context"
	"fmt"
	"math"

	"github.com/open-nerve/NerveProject/server/internal/modules/notification/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

// PurgeNotifications commits one bounded page of the notifications' purge
// (purge.sql) on the pool, so it commits independently of any caller's
// transaction.
func (s *Store) PurgeNotifications(ctx context.Context, b purge.Batch) (purge.Page, error) {
	if b.Limit < 1 || b.Limit > math.MaxInt32 {
		return purge.Page{After: b.After}, fmt.Errorf("purge batch must be from 1 to 2147483647, got %d", b.Limit)
	}
	row, err := gen.New(s.pool).PurgeNotifications(ctx, gen.PurgeNotificationsParams{Cutoff: &b.Cutoff, AfterID: b.After, BatchLimit: int32(b.Limit)})
	if err != nil {
		return purge.Page{After: b.After}, fmt.Errorf("purge notifications: %w", err)
	}
	return purge.Page{Scanned: int(row.Scanned), Deleted: int(row.Deleted), After: row.AfterID}, nil
}
