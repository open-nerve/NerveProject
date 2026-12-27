package postgresadapter

import (
	"github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

// Purger purges the module's tables, children before parents, so no parent's
// CASCADE takes a child's rows first. The states and the projects stay while
// one of protected refers to them.
func (s *Store) Purger(protected []purge.Reference) *purge.Purger {
	q := gen.New(s.pool)
	return purge.New([]purge.Step{
		purge.Rows("project_user_properties", q.PurgeProjectUserProperties),
		purge.Rows("project_members", q.PurgeProjectMembers),
		purge.Rows("labels", q.PurgeLabels),
		purge.Protected("states", q.PurgeStatesCandidates, q.DeletePurgeStates, protected),
		purge.Protected("projects", q.PurgeProjectsCandidates, q.DeletePurgeProjects, protected),
	})
}
