package postgresadapter

import (
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

// Purger purges the module's tables, children before parents, so no parent's
// CASCADE takes a child's rows first. The workspaces stay while one of
// protected refers to them.
func (s *Store) Purger(protected []purge.Reference) *purge.Purger {
	q := gen.New(s.pool)
	return purge.New([]purge.Step{
		purge.Rows("workspace_user_properties", q.PurgeWorkspaceUserProperties),
		purge.Rows("workspace_member_invites", q.PurgeWorkspaceMemberInvites),
		purge.Rows("workspace_members", q.PurgeWorkspaceMembers),
		purge.Protected("workspaces", q.PurgeWorkspacesCandidates, q.DeletePurgeWorkspaces, protected),
	})
}
