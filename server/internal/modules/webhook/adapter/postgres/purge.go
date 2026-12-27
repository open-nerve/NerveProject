package postgresadapter

import (
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

// Purger purges the webhooks (M8 P2b spec §2.7), the module's one step: no
// other table references them but the delivery log, whose rows go with them by
// its cascade, so the module purges after navigation and before the issue
// module, its parents workspaces and users later still (M8 design 4.3, M8 P2b
// spec R13).
func (s *Store) Purger() *purge.Purger {
	q := gen.New(s.pool)
	return purge.New([]purge.Step{
		purge.Rows("webhooks", q.PurgeWebhooks),
	})
}
