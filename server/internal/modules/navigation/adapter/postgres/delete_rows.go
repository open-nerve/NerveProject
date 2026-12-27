package postgresadapter

import (
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/platform/rowdeletion"
)

// ProjectDeletion soft-deletes a deleted project's views, every account's
// favorites of it and of what is in it, and every account's recent visits of
// it and of its work items (delete_rows.sql; P3b spec 2.7, P3c spec 2.6, R11,
// P3d spec 2.6). A row deleted before keeps its deletion.
func (s *Store) ProjectDeletion() []rowdeletion.Step {
	return []rowdeletion.Step{
		rowdeletion.Rows("issue_views", s.queries, (*gen.Queries).DeleteProjectViews),
		rowdeletion.Rows("user_favorites", s.queries, (*gen.Queries).DeleteProjectFavorites),
		rowdeletion.Rows("user_recent_visits", s.queries, (*gen.Queries).DeleteProjectRecentVisits),
	}
}

// WorkspaceDeletion soft-deletes a deleted workspace's own views and
// favorites, those without a project; its projects' are their own deletions'.
// Of the favorites the folders come first, the total order of favorite rows
// (P3c spec 2.8). No recent visit is outside a project.
func (s *Store) WorkspaceDeletion() []rowdeletion.Step {
	return []rowdeletion.Step{
		rowdeletion.Rows("issue_views", s.queries, (*gen.Queries).DeleteWorkspaceViews),
		rowdeletion.Rows("user_favorites", s.queries, (*gen.Queries).DeleteWorkspaceFavoriteFolders),
		rowdeletion.Rows("user_favorites", s.queries, (*gen.Queries).DeleteWorkspaceFavoriteItems),
	}
}
