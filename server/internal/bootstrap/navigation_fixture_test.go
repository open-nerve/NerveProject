package bootstrap

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/navigation"
	navigationriver "github.com/open-nerve/NerveProject/server/internal/modules/navigation/adapter/river"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// seedViews writes, directly, a saved view of project and a saved view of
// its workspace, both owned by owner (M7 P3b spec 2.3), each deleted when
// and as its parent is: a live parent's view is live, the owner's writing;
// a deleted parent's is deleted at its instant by its deleter, deleted_at,
// updated_at and updated_by_id as the parent's, as the parent's deletion
// deletes its views (spec 2.7). The deletion and purge guards write the
// navigation module's rows as fixtures.
func seedViews(t *testing.T, pool *pgxpool.Pool, project, owner uuid.UUID) {
	t.Helper()
	if tag, err := pool.Exec(pgtest.Soon(t), `INSERT INTO issue_views (id, workspace_id, project_id, name, filters, display_filters, display_properties,
			owned_by_id, created_by_id, updated_by_id, created_at, updated_at, deleted_at)
		SELECT $1::uuid, p.workspace_id, p.id, 'Urgent', '{"priority":["urgent"]}'::jsonb, $3::jsonb, $4::jsonb, $5::uuid, $5::uuid,
			CASE WHEN p.deleted_at IS NULL THEN $5::uuid ELSE p.updated_by_id END, coalesce(p.deleted_at, now()), coalesce(p.deleted_at, now()), p.deleted_at
		FROM projects AS p WHERE p.id = $6
		UNION ALL SELECT $2::uuid, w.id, NULL, 'Urgent everywhere', '{"priority":["urgent"]}'::jsonb, jsonb_set($3::jsonb, '{layout}', '"spreadsheet"'), $4::jsonb,
			$5::uuid, $5::uuid, CASE WHEN w.deleted_at IS NULL THEN $5::uuid ELSE w.updated_by_id END, coalesce(w.deleted_at, now()),
			coalesce(w.deleted_at, now()), w.deleted_at
		FROM projects AS p JOIN workspaces AS w ON w.id = p.workspace_id WHERE p.id = $6`,
		uuid.NewV7(), uuid.NewV7(), defaultDisplay, defaultProperties, owner, project); err != nil || tag.RowsAffected() != 2 {
		t.Fatalf("seeding the views of %s and its workspace: %d rows, %v; want 2", project, tag.RowsAffected(), err)
	}
}

// seedFavorites writes, directly, three favorites of owner (M7 P3c spec
// 2.3): his favorite of project, and in its workspace his folder named for
// the project and his favorite of a workspace's view in it, the favorite
// older than the folder it was moved into. Each is deleted when and as its
// parent is, as seedViews' views: the project's favorite with the project,
// the folder and the favorite in it with the workspace (spec 2.6). The
// purge guards see each table's rows deleted by its own statements as the
// runtime role; a folder's purge would take younger favorites in it
// through parent_id's CASCADE, which runs as the table's owner
// (navigation's TestPurgeUserFavorites pins that cascade).
func seedFavorites(t *testing.T, pool *pgxpool.Pool, project, owner uuid.UUID) {
	t.Helper()
	favorite, folder := uuid.NewV7(), uuid.NewV7()
	if favorite.Compare(folder) > 0 {
		favorite, folder = folder, favorite
	}
	if tag, err := pool.Exec(pgtest.Soon(t), `INSERT INTO user_favorites (id, workspace_id, project_id, user_id, entity_type, entity_identifier, name,
			parent_id, sequence, created_by_id, updated_by_id, created_at, updated_at, deleted_at)
		SELECT $1::uuid, p.workspace_id, p.id, $4::uuid, 'project', p.id, NULL, NULL::uuid, 65535, $4::uuid,
			CASE WHEN p.deleted_at IS NULL THEN $4::uuid ELSE p.updated_by_id END, coalesce(p.deleted_at, now()), coalesce(p.deleted_at, now()), p.deleted_at
		FROM projects AS p WHERE p.id = $5
		UNION ALL SELECT $2::uuid, w.id, NULL, $4::uuid, 'folder', NULL, 'Pinned ' || p.identifier, NULL::uuid, 75535, $4::uuid,
			CASE WHEN w.deleted_at IS NULL THEN $4::uuid ELSE w.updated_by_id END, coalesce(w.deleted_at, now()), coalesce(w.deleted_at, now()), w.deleted_at
		FROM projects AS p JOIN workspaces AS w ON w.id = p.workspace_id WHERE p.id = $5
		UNION ALL SELECT $3::uuid, w.id, NULL, $4::uuid, 'view', gen_random_uuid(), NULL, $2::uuid, 85535, $4::uuid,
			CASE WHEN w.deleted_at IS NULL THEN $4::uuid ELSE w.updated_by_id END, coalesce(w.deleted_at, now()), coalesce(w.deleted_at, now()), w.deleted_at
		FROM projects AS p JOIN workspaces AS w ON w.id = p.workspace_id WHERE p.id = $5`,
		uuid.NewV7(), folder, favorite, owner, project); err != nil || tag.RowsAffected() != 3 {
		t.Fatalf("seeding the favorites of %s and its workspace: %d rows, %v; want 3", project, tag.RowsAffected(), err)
	}
}

// seedRecentVisits writes, directly, two recent visits of owner (M7 P3d
// spec 2.3): his visit of project and his visit of a work item of it, the
// work item's id any, entity_identifier being no foreign key. Each is
// deleted when and as the project is, as seedViews' view of the project:
// the project's deletion deletes every visit under it, of it and of its
// work items, and so does its workspace's through it (spec 2.6). Two
// visits a project keep an account far within the cap of 20 in a
// workspace, which a trim would enforce with DELETEs the purge guards
// would count.
func seedRecentVisits(t *testing.T, pool *pgxpool.Pool, project, owner uuid.UUID) {
	t.Helper()
	if tag, err := pool.Exec(pgtest.Soon(t), `INSERT INTO user_recent_visits (id, workspace_id, project_id, user_id, entity_type, entity_identifier,
			visited_at, created_by_id, updated_by_id, created_at, updated_at, deleted_at)
		SELECT v.id, p.workspace_id, p.id, $3::uuid, v.kind, coalesce(v.target, p.id), coalesce(p.deleted_at, now()), $3::uuid,
			CASE WHEN p.deleted_at IS NULL THEN $3::uuid ELSE p.updated_by_id END, coalesce(p.deleted_at, now()), coalesce(p.deleted_at, now()), p.deleted_at
		FROM projects AS p, (VALUES ($1::uuid, 'project', NULL::uuid), ($2::uuid, 'issue', gen_random_uuid())) AS v (id, kind, target)
		WHERE p.id = $4`, uuid.NewV7(), uuid.NewV7(), owner, project); err != nil || tag.RowsAffected() != 2 {
		t.Fatalf("seeding the recent visits of %s: %d rows, %v; want 2", project, tag.RowsAffected(), err)
	}
}

// seedProjectFavorite writes, directly, owner's undeleted favorite of the
// undeleted project, as seedFavorites' first, after the project's archive
// deleted every favorite under it (M7 P3c spec 2.6, R12): the deletion
// guards need a live row under the project they delete. While the one
// seedFavorites wrote is undeleted, the partial unique index of a target's
// favorites refuses it.
func seedProjectFavorite(t *testing.T, pool *pgxpool.Pool, project, owner uuid.UUID) {
	t.Helper()
	if tag, err := pool.Exec(pgtest.Soon(t), `INSERT INTO user_favorites (id, workspace_id, project_id, user_id, entity_type, entity_identifier, sequence,
			created_by_id, updated_by_id, created_at, updated_at)
		SELECT $1::uuid, p.workspace_id, p.id, $2::uuid, 'project', p.id, 65535, $2::uuid, $2::uuid, now(), now()
		FROM projects AS p WHERE p.id = $3 AND p.deleted_at IS NULL`, uuid.NewV7(), owner, project); err != nil || tag.RowsAffected() != 1 {
		t.Fatalf("seeding the favorite of %s again: %d rows, %v; want 1", project, tag.RowsAffected(), err)
	}
}

// holdNavigationDeletion holds a row lock on one of the project's live
// views: the first batch of the deletion of the project's views waits for
// it, so the views stay as they were while the app and its River worker
// keep running (spec R8).
func holdNavigationDeletion(t *testing.T, pool *pgxpool.Pool, project uuid.UUID) pgx.Tx {
	t.Helper()
	var id uuid.UUID
	if err := pool.QueryRow(t.Context(), "SELECT id FROM issue_views WHERE project_id=$1 AND deleted_at IS NULL ORDER BY id LIMIT 1", project).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return holding(t, pool, "SELECT 1 FROM issue_views WHERE id=$1 FOR UPDATE", id)
}

// waitNavigationDeletion waits for the one navigation.delete_rows job of
// the deleted parent id, a project's views or, scope "workspace", a
// workspace's own (spec 2.7): the parent's deletion moment and deleter its
// arguments, on the default queue with River's 25 attempts, completed in
// its first attempt without a failure.
func waitNavigationDeletion(t *testing.T, pool *pgxpool.Pool, scope string, id uuid.UUID) {
	t.Helper()
	parents, ok := map[string]string{"project": "projects", "workspace": "workspaces"}[scope]
	if !ok {
		t.Fatalf("no navigation deletion of the views of a %s", scope)
	}
	var at time.Time
	var by uuid.UUID
	if err := pool.QueryRow(pgtest.Soon(t), "SELECT deleted_at,updated_by_id FROM "+parents+" WHERE id=$1", id).Scan(&at, &by); err != nil {
		t.Fatal(err)
	}
	requestEventuallyWithin(t, "navigation deletion completed", 15*time.Second, func(ctx context.Context) bool {
		rows, err := pool.Query(ctx, "SELECT args,state::text,attempt,coalesce(cardinality(errors),0),queue,max_attempts FROM river_job WHERE kind=$1 AND args->>'scope'=$2 AND args->>'id'=$3",
			navigationriver.DeleteRowsKind, scope, id.String())
		if err != nil {
			t.Fatal(err)
		}
		defer rows.Close()
		count, complete := 0, false
		for rows.Next() {
			var raw []byte
			var state, queue string
			var attempt, failures, maxAttempts int
			if err := rows.Scan(&raw, &state, &attempt, &failures, &queue, &maxAttempts); err != nil {
				t.Fatal(err)
			}
			var args navigationriver.DeleteRowsArgs
			var fields map[string]any
			if err := json.Unmarshal(raw, &args); err != nil {
				t.Fatal(err)
			}
			if err := json.Unmarshal(raw, &fields); err != nil {
				t.Fatal(err)
			}
			if string(args.Scope) != scope || args.ID != id || !args.At.Equal(at) || args.By != by || len(fields) != 4 || queue != "default" || maxAttempts != 25 {
				t.Fatalf("navigation deletion job lost the deletion's context: %s %s/%d; want %s %s at %s by %s", raw, queue, maxAttempts, scope, id, at, by)
			}
			if failures != 0 || attempt > 1 || state == "cancelled" || state == "discarded" {
				t.Fatalf("navigation deletion job failed: %s attempt=%d failures=%d", state, attempt, failures)
			}
			count++
			complete = state == "completed"
		}
		if err := rows.Err(); err != nil {
			t.Fatal(err)
		}
		if count > 1 {
			t.Fatalf("%s %s navigation deletion jobs=%d want exactly one", scope, id, count)
		}
		return complete
	})
}

// navigationDeletionJobsForTest are the navigation module's request workers
// as newApp registers them, for a test that runs its own Runner in place of
// the app's: the deletion events it publishes enqueue navigation.delete_rows
// too.
func navigationDeletionJobsForTest(pool *pgxpool.Pool, cfg config.Config) []jobs.Job {
	return navigation.New(navigation.Deps{Pool: pool, Deletions: newDeletions(newTransactions(pool, cfg.Database), cfg.Cleanup)}).Jobs()
}

// lockedRow is one row a probe looks at: a table and its WHERE clause over
// the row's id.
type lockedRow struct {
	from string
	id   uuid.UUID
}

func (r lockedRow) String() string { return strings.Fields(r.from)[0] + " " + r.id.String() }

// racedWrite is one write of a race through the app: the account that
// sends it, its method, its path and its body; the statement, its sqlc
// query's name, at which it waits for the row held; and the rows it holds
// no lock on meanwhile (free).
type racedWrite struct {
	actor, method, path, body, statement string
	free                                 []lockedRow
}

// racedAnswer is what a racer answered: its request and its whole answer.
type racedAnswer struct {
	req   *http.Request
	whole wholeAnswer
}

// answeredRace checks that a answered want and returns its body.
func answeredRace(t *testing.T, a racedAnswer, want int) string {
	t.Helper()
	if a.whole.status != want {
		t.Errorf("%s %s = %d %s; want %d", a.req.Method, a.req.URL.Path, a.whole.status, a.whole.body, want)
	}
	return a.whole.body
}

// bothFavor is the ids of alice's and bob's new favorites of the target id
// of kind, in acme, at the top.
func (w issueWorld) bothFavor(t *testing.T, kind string, id uuid.UUID) []uuid.UUID {
	t.Helper()
	return []uuid.UUID{w.favorID(t, "alice", "acme", favoriteBody(kind, id)), w.favorID(t, "bob", "acme", favoriteBody(kind, id))}
}

// race has another transaction hold the row id of table with lock, then
// sends first and second through the app, each proven waiting for it at
// its statement, the second behind the first, and neither holding a lock
// on its free rows; the other transaction then ends, and each answers
// within 10 seconds, checked against the contract. A cell that fails
// before ends the other transaction and collects both answers once it is
// over, so that no write of it is left to run into the next cell.
func (w issueWorld) race(t *testing.T, table, lock string, id uuid.UUID, first, second racedWrite) (racedAnswer, racedAnswer) {
	t.Helper()
	waitForFanouts(t, w.pool)
	racers := []racedWrite{first, second}
	pending := make([]<-chan answer, len(racers))
	t.Cleanup(func() {
		for _, ch := range pending {
			if ch == nil {
				continue
			}
			select {
			case <-ch:
			case <-time.After(10 * time.Second):
				t.Error("a raced write did not answer within 10s")
			}
		}
	})
	other := holding(t, w.pool, "SELECT 1 FROM "+table+" WHERE id = $1 "+lock, id)
	holder := other.Conn().PgConn().PID()
	reqs, probes := make([]*http.Request, len(racers)), make([]*requestProbe, len(racers))
	var firstPID uint32
	for n, r := range racers {
		var body []byte
		if r.body != "" {
			body = []byte(r.body)
		}
		reqs[n] = newRequest(t, r.method, w.base+r.path, w.tokens[r.actor], body)
		w.contract.CheckRequest(t, reqs[n])
		probes[n] = w.requests.observe(reqs[n])
		pending[n] = sendInBackground(reqs[n])
		pid := requestBlocked(t, w.pool, probes[n], holder, table)
		sample, waiting := readRequestLock(t, pgtest.Soon(t), w.pool, probes[n])
		if !waiting || !strings.Contains(sample.query, "-- name: "+r.statement+" ") {
			t.Errorf("%s %s waits (%v) in %q; want its %s", r.method, r.path, waiting, strings.Join(strings.Fields(sample.query), " "), r.statement)
		}
		if n == 0 {
			firstPID = pid
		} else if !slices.Contains(sample.blockers, int32(firstPID)) {
			t.Errorf("%s %s waits behind %v; want behind the first write's PID %d", r.method, r.path, sample.blockers, firstPID)
		}
	}
	for n, r := range racers {
		for _, row := range r.free {
			if got := requestRowLock(t, w.pool, w.pool, probes[n], row.from, row.id); got != "no lock" {
				t.Errorf("%s %s holds %s %s while it waits at %s; want no lock", r.method, r.path, row, got, r.statement)
			}
		}
	}
	if err := other.Rollback(context.Background()); err != nil {
		t.Fatal(err)
	}
	out := make([]racedAnswer, len(racers))
	for n := range racers {
		a := receiveWithin(t, pending[n], 10*time.Second, "the answer to "+reqs[n].Method+" "+reqs[n].URL.Path)
		pending[n] = nil
		if a.err != nil {
			t.Fatal(a.err)
		}
		w.contract.CheckResponse(t, reqs[n], a.res)
		out[n] = racedAnswer{reqs[n], wholeAnswerOf(a.res, a.body)}
	}
	return out[0], out[1]
}

// refusedRaceAsAbsent checks that a, the actor's change or deletion of a
// favorite with body, answered 404 navigation.favorite_not_found, byte for
// byte as the same write on an id no favorite has (spec 2.7).
func (w issueWorld) refusedRaceAsAbsent(t *testing.T, a racedAnswer, actor, body string) {
	t.Helper()
	absent := w.whole(t, actor, a.req.Method, favoritePath(uuid.NewV7()), body)
	if absent.status != http.StatusNotFound || problemCode(t, []byte(absent.body)) != "navigation.favorite_not_found" {
		t.Fatalf("%s of an absent favorite as %s: %+v; want 404 navigation.favorite_not_found", a.req.Method, actor, absent)
	}
	if a.whole != absent {
		t.Errorf("%s %s as %s:\n%+v\nwant, as an absent one's,\n%+v", a.req.Method, a.req.URL.Path, actor, a.whole, absent)
	}
}

// recorded checks a, the answer to the recording req: 204, as the contract
// declares it.
func (w issueWorld) recorded(t *testing.T, req *http.Request, a answer) {
	t.Helper()
	if a.err != nil {
		t.Fatal(a.err)
	}
	w.contract.CheckResponse(t, req, a.res)
	if a.res.StatusCode != http.StatusNoContent {
		t.Errorf("the recording = %d %s, want 204", a.res.StatusCode, a.body)
	}
}

// undeletedVisits is how many undeleted recent visits owner has in acme.
func (w issueWorld) undeletedVisits(t *testing.T, owner uuid.UUID) int {
	t.Helper()
	var n int
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM user_recent_visits WHERE user_id = $1 AND workspace_id = $2 AND deleted_at IS NULL",
		owner, w.acme).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// viewWaits is serializeAtObserved with a write of a view second: once the
// first holds its row of table past its writes, the second waits for that
// row at statement, its own sqlc query, and meanwhile holds no lock on the
// row of view, when it names one: a view's row is its write's last lock
// (P3b spec 2.6).
func (w issueWorld) viewWaits(t *testing.T, table, statement string, view *uuid.UUID, first, second racingWrite, a, b *exchange) {
	t.Helper()
	w.serializeAtObserved(t, table, first, second, a, b, func(_, waiter *requestProbe) {
		sample, waiting := readRequestLock(t, pgtest.Soon(t), w.pool, waiter)
		if f := strings.Fields(sample.query); !waiting || len(f) < 3 || f[0] != "--" || f[1] != "name:" || f[2] != statement {
			t.Errorf("the view's write waits (%v) running %q; want it waiting at %s", waiting, sample.query, statement)
		}
		if view != nil && heldBy(t, w.pool, "SELECT 1 FROM issue_views WHERE id = $1 FOR UPDATE", *view) {
			t.Errorf("the view's write holds the view's row while it waits at %s", statement)
		}
	})
}

// refusedAsAbsent checks that e, the account name's write with body,
// answered 404 code, byte for byte as the same write on absent, a path
// that names nothing that ever was, answers (P3b spec 2.2, 2.5).
func (w issueWorld) refusedAsAbsent(t *testing.T, e exchange, name, absent, body, code string) {
	t.Helper()
	got := w.answered(t, e, http.StatusNotFound)
	none := newNavigationRoute(t, w.pool, postgres.NewTxManager(w.pool, 2*time.Second)).answerWithin(t, w.contract, e.req.Method, absent,
		w.ids[name], body, http.StatusNotFound)
	if got != none || refusalOf(t, []byte(got), false) != code {
		t.Errorf("%s %s = %s; want 404 %s, byte for byte as on %s: %s", e.req.Method, e.req.URL.Path, got, code, absent, none)
	}
}
