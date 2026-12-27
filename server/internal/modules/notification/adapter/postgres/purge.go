package postgresadapter

import (
	"github.com/open-nerve/NerveProject/server/internal/modules/notification/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

// Purger purges the module's one table, which no other table references, so
// the module purges before the issue module (M7 design 4.3).
func (s *Store) Purger() *purge.Purger {
	q := gen.New(s.pool)
	return purge.New([]purge.Step{
		purge.Rows("notifications", q.PurgeNotifications),
	})
}
