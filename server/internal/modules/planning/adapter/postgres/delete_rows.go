package postgresadapter

import (
	"github.com/open-nerve/NerveProject/server/internal/modules/planning/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/platform/rowdeletion"
)

// ProjectDeletion soft-deletes a deleted project's planning rows, archived
// ones too (delete_rows.sql): each parent before its children (M6 P2 spec
// R16), the pages' display settings after the module links (P3b spec 2.5).
func (s *Store) ProjectDeletion() []rowdeletion.Step {
	return []rowdeletion.Step{
		rowdeletion.Rows("cycles", s.queries, (*gen.Queries).DeleteProjectCycles),
		rowdeletion.Rows("modules", s.queries, (*gen.Queries).DeleteProjectModules),
		rowdeletion.Rows("module_members", s.queries, (*gen.Queries).DeleteProjectModuleMembers),
		rowdeletion.Rows("module_links", s.queries, (*gen.Queries).DeleteProjectModuleLinks),
		rowdeletion.Rows("cycle_user_properties", s.queries, (*gen.Queries).DeleteProjectCycleUserProperties),
		rowdeletion.Rows("module_user_properties", s.queries, (*gen.Queries).DeleteProjectModuleUserProperties),
	}
}
