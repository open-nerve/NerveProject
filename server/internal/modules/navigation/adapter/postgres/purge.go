package postgresadapter

import (
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

// Purger purges the views, then the favorites (P3c spec 2.6), then the recent
// visits (P3d spec 2.6). No other table references any of them, a folder's
// favorites referencing the folder within its own table, so the module purges
// before the issue module (M7 design 4.3, P3b spec 2.7).
func (s *Store) Purger() *purge.Purger {
	q := gen.New(s.pool)
	return purge.New([]purge.Step{
		purge.Rows("issue_views", q.PurgeIssueViews),
		purge.Rows("user_favorites", q.PurgeUserFavorites),
		purge.Rows("user_recent_visits", q.PurgeUserRecentVisits),
	})
}
