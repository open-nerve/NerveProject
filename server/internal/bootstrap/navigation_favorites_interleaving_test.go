package bootstrap

import (
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// A write of one's favorite interleaved with a write that decides it (M7
// P3c spec 2.5, 2.6, 2.8, 4), each on the app as it runs, both through its
// API: in each cell another transaction holds the one row both writes
// lock, the target's project's, a view's, a folder's or a favorite's, with
// a lock each waits for; the first write is sent and is proven waiting for
// it at its own lock statement; then the second, proven waiting at its
// own, behind the first, whose PID blocks it; meanwhile neither holds a
// lock on the rows the total order of favorites' rows takes after the one
// it waits for (free). Then the other transaction ends: the first takes
// the row and commits before the second takes it, and the second decides
// under its locks on what the first left. Each wait is the request's own,
// its PID's, and caused by the other transaction (requestBlocked), each
// row it holds or does not its own transaction's lock (requestRowLock).

// TestFavoriteWritesInterleaveWithArchives races a creation, a change and a
// deletion of a favorite, in each order, with what decides it: a project's
// archive, a cycle's archive, a cycle's deletion, a view's deletion, a
// project's deletion and a member's removal (favoriteCompetitors); and a
// folder's deletion with a move of a favorite into it, a creation of one in
// it and a change of one in it that names it its parent again
// (favoritesRaceAFolder); and the deletion of a favorite, and of a folder
// that holds it, with a creation of a favorite of its target again by the
// same account (favoritesRaceARecreation). One world, issueWorld's on an observed
// app, with Web's cycles and views turned on: each cell makes its own
// target, so that no cell sees another's; each group is a
// subtest, and each cell one of it. No work item is made, so no fan-out
// is pending; a project's deletion waits for its jobs, so that none takes
// the app's connections from the next cell's writes.
func TestFavoriteWritesInterleaveWithArchives(t *testing.T) {
	t.Parallel()
	dbURL := pgtest.NewDatabase(t)
	w := newIssueWorldOnRequests(t, dbURL, openPool(t, dbURL), func(*config.Config) {}, &requestQueries{})
	w.turnCyclesOn(t, w.web)
	w.changeProject(t, w.web, `{"issue_views_view":true}`)
	for _, c := range favoriteCompetitors(w) {
		t.Run(c.name, func(t *testing.T) { favoritesRaceATarget(t, w, c) })
	}
	t.Run("a folder's deletion", func(t *testing.T) { favoritesRaceAFolder(t, w) })
	t.Run("one's favorite deleted and created again", func(t *testing.T) { favoritesRaceARecreation(t, w) })
}

// favoriteRowLocked is the lockedRow of the favorite id.
func favoriteRowLocked(id uuid.UUID) lockedRow { return lockedRow{"user_favorites WHERE id = $1", id} }

// refusedRace checks that a answered want with the refusal code (refusalOf:
// the code, then each field's).
func refusedRace(t *testing.T, a racedAnswer, want int, code string) {
	t.Helper()
	if body := answeredRace(t, a, want); a.whole.status == want && refusalOf(t, []byte(body), false) != code {
		t.Errorf("%s %s = %s; want %s", a.req.Method, a.req.URL.Path, body, code)
	}
}

// liveFavoritesOf counts every account's undeleted favorites of the target
// id, and those whose parent it is.
func liveFavoritesOf(t *testing.T, pool *pgxpool.Pool, id uuid.UUID) int {
	t.Helper()
	var n int
	if err := pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM user_favorites WHERE (entity_identifier = $1 OR parent_id = $1) AND deleted_at IS NULL",
		id).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// favoriteDeletedBefore checks that the favorite id is deleted by by, and
// last changed by him at that moment, before at when at is given: its own
// deletion's, which a later cascade or job leaves as it is.
func favoriteDeletedBefore(t *testing.T, pool *pgxpool.Pool, id, by uuid.UUID, at time.Time) {
	t.Helper()
	r := favoriteRowOf(t, pool, id)
	if r.deletedAt == nil || !r.deletedAt.Equal(r.updatedAt) || r.updatedBy != by || (!at.IsZero() && !r.deletedAt.Before(at)) {
		t.Errorf("the favorite %s: %s; want deleted and last changed by %s at one moment, before %s", id, r, by, at.UTC().Format(time.RFC3339Nano))
	}
}
