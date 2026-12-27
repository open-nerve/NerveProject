package postgresadapter

import (
	"github.com/open-nerve/NerveProject/server/internal/modules/planning/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

// Purger purges the module's tables, children before parents, so no parent's
// CASCADE takes a child's rows first (M6 P2 spec 2.4, P3b spec 2.5).
func (s *Store) Purger() *purge.Purger {
	q := gen.New(s.pool)
	return purge.New([]purge.Step{
		purge.Rows("module_user_properties", q.PurgeModuleUserProperties),
		purge.Rows("module_links", q.PurgeModuleLinks),
		purge.Rows("module_members", q.PurgeModuleMembers),
		purge.Rows("modules", q.PurgeModules),
		purge.Rows("cycle_user_properties", q.PurgeCycleUserProperties),
		purge.Rows("cycles", q.PurgeCycles),
	})
}
