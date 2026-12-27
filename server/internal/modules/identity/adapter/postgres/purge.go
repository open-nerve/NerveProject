package postgresadapter

import (
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

// Purger purges the module's one table whose rows are soft-deleted.
func (s *Store) Purger() *purge.Purger {
	q := gen.New(s.pool)
	return purge.New([]purge.Step{
		purge.Rows("api_tokens", q.PurgeAPITokens),
	})
}
