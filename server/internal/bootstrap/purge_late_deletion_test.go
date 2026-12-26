package bootstrap

import (
	"context"
	"reflect"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	assetriver "github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/river"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// purgeLateDeletionNeeds is how long after its app starts a subtest of
// TestPurgeParentCascadesUnprocessedIssueRows must not meet another asset
// cleanup: five times its longest run (8.1 s in five local runs; CI prints
// no per-test time), rounded up to a minute, and never under two minutes, so
// that a one-minute cleanup interval fails the guard (M7-M8-07.3).
const purgeLateDeletionNeeds = 2 * time.Minute

// This is an isolated storage state: only the parent tombstone is written.
// Asset recovery must finish before the protected parent CASCADE proceeds.
// The request-driven River lifecycle is tested separately. This fixture alone
// claims no delete_rows worker, retry or deadlock property.
func TestPurgeParentCascadesUnprocessedIssueRows(t *testing.T) {
	t.Parallel()
	for _, parent := range []string{"projects", "workspaces"} {
		t.Run(parent, func(t *testing.T) {
			var interval time.Duration
			w := newRetentionWorldWith(t, func(cfg *config.Config) { interval = cfg.Files.CleanupInterval })
			if interval < purgeLateDeletionNeeds {
				t.Fatalf("M7-M8-07.3: the next asset cleanup (every %s) must stay out of this test's %s window", interval, purgeLateDeletionNeeds)
			}
			registerAccount(t, w.contract, w.base, "member@example.com")
			var parents []uuid.UUID
			for _, slug := range []string{"old", "recent", "kept"} {
				workspace := seedWorkspace(t, w.contract, w.base, w.pool, w.tokens["alice"], slug)
				id := workspace
				if parent == "projects" {
					if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT id FROM projects WHERE workspace_id=$1 AND name='Web'", workspace).Scan(&id); err != nil {
						t.Fatal(err)
					}
				}
				parents = append(parents, id)
			}
			// The app's start-time asset cleanup completes before any snapshot;
			// its next run is an interval away, which the guard above keeps
			// beyond this subtest's window. Run after the tombstones, it would
			// recover the 61-day parent's assets at the parent's stamp, and the
			// first pass below would meet them recovered instead of blocking.
			waitForCompletedKinds(t, w.pool, map[string]int{assetriver.CleanupKind: 1}, &lockedBuffer{})
			keys := keysTo(t, w.pool, parent)
			// Every FK endpoint has fixture rows, including comment_reactions and
			// drafts. Record IDs now so an absent parent cannot hide surviving children.
			recorded := map[foreignKey][]uuid.UUID{}
			kept := map[foreignKey]string{}
			recent := map[foreignKey]string{}
			for _, k := range keys {
				ids := k.undeleted(t, w.pool, parents[0])
				if len(ids) == 0 {
					t.Fatalf("%s has no live child to cascade", k)
				}
				recorded[k] = append(ids, k.deleted(t, w.pool, parents[0])...)
				kept[k] = k.rows(t, w.pool, parents[2])
				if kept[k] == "" {
					t.Fatalf("%s has no live neighbor", k)
				}
			}
			// A project cascade also leaves its live sibling and unassigned
			// drafts in the same workspace untouched.
			var sibling uuid.UUID
			var looseDrafts string
			siblingRows := map[foreignKey]string{}
			if parent == "projects" {
				if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT id FROM projects WHERE workspace_id=(SELECT workspace_id FROM projects WHERE id=$1) AND id<>$1", parents[0]).Scan(&sibling); err != nil {
					t.Fatal(err)
				}
				for _, k := range keys {
					siblingRows[k] = k.rows(t, w.pool, sibling)
				}
				if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT jsonb_agg(to_jsonb(d) ORDER BY id)::text FROM draft_issues d WHERE project_id IS NULL AND workspace_id=(SELECT workspace_id FROM projects WHERE id=$1)", sibling).Scan(&looseDrafts); err != nil {
					t.Fatal(err)
				}
			}
			// Exercise issue self-CASCADE as well as the already seeded label tree.
			issueKey := foreignKey{parent, "issues", "workspace_id"}
			if parent == "projects" {
				issueKey.column = "project_id"
			}
			items := recorded[issueKey]
			if len(items) < 2 {
				t.Fatal("fixture needs issue descendants")
			}
			underWorkItem(t, w.pool, items[0], items[1])
			// Also record every issue-level FK, including the second-level comment
			// reaction chain, independently of the direct parent-key guard.
			descendants := map[foreignKey][]uuid.UUID{}
			for _, k := range keysTo(t, w.pool, "issues") {
				for _, id := range items {
					descendants[k] = append(descendants[k], k.undeleted(t, w.pool, id)...)
					descendants[k] = append(descendants[k], k.deleted(t, w.pool, id)...)
				}
				if len(descendants[k]) == 0 {
					t.Fatalf("%s missing issue descendant", k)
				}
			}
			accounts := tableRows(t, w.pool, func(name string) bool { return name != "public.users" && name != "public.profiles" })
			at := time.Now().UTC().Truncate(time.Microsecond)
			// Both tombstones commit together. The recent parent chain has no old
			// ancestor, so its 59-day children cannot disappear through another purge.
			tx, err := w.pool.Begin(pgtest.Soon(t))
			if err != nil {
				t.Fatal(err)
			}
			defer requestRelease(t, tx)
			for i, age := range []int{61, 59} {
				if _, err := tx.Exec(pgtest.Soon(t), "UPDATE "+pgx.Identifier{parent}.Sanitize()+" SET deleted_at=$2,updated_at=$2,updated_by_id=$3 WHERE id=$1", parents[i], at.Add(-time.Duration(age)*24*time.Hour), w.ids["alice"]); err != nil {
					t.Fatal(err)
				}
			}
			// Snapshot the recent parent while its updated row is still uncommitted.
			// Child rows remain exactly as seeded, including their earlier tombstones.
			for _, k := range keys {
				var body string
				if err := tx.QueryRow(pgtest.Soon(t), "SELECT coalesce(string_agg(r::text,E'\\n' ORDER BY r::text),'') FROM "+pgx.Identifier{k.table}.Sanitize()+" r WHERE "+k.scope(), parents[1]).Scan(&body); err != nil {
					t.Fatal(err)
				}
				recent[k] = body
			}
			if err := tx.Commit(context.Background()); err != nil {
				t.Fatal(err)
			}
			if _, err := drainPurge(retentionPurge(w, at), pgtest.Soon(t)); err != nil {
				t.Fatal(err)
			}
			// The first pass cannot erase assets or their required ancestors.
			assetKey := foreignKey{parent, "file_assets", "workspace_id"}
			if parent == "projects" {
				assetKey.column = "project_id"
			}
			if len(assetKey.undeleted(t, w.pool, parents[0])) == 0 {
				t.Fatal("parent CASCADE erased unrecovered assets")
			}
			recoverAssetRows(t, w, at)
			// Recovery adopts each parent's original stamp. Recent assets stay
			// retained, while every other recent row must remain byte-identical.
			for _, id := range parents[:2] {
				var bad int
				if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM file_assets a JOIN "+parent+" p ON p.id=a."+assetKey.column+" WHERE p.id=$1 AND (a.deleted_at IS DISTINCT FROM p.deleted_at OR a.deleted_by_id IS DISTINCT FROM p.updated_by_id OR a.updated_at IS DISTINCT FROM p.deleted_at)", id).Scan(&bad); err != nil || bad != 0 {
					t.Fatalf("recovery lost parent stamp: bad=%d err=%v", bad, err)
				}
			}
			recent[assetKey] = assetKey.rows(t, w.pool, parents[1])
			if _, err := drainPurge(retentionPurge(w, at), pgtest.Soon(t)); err != nil {
				t.Fatal(err)
			}
			for k, ids := range recorded {
				if rows := k.asText(t, w.pool, ids); rows != "" {
					t.Errorf("parent CASCADE left %s rows: %s", k, rows)
				}
				if rows := k.rows(t, w.pool, parents[2]); rows != kept[k] {
					t.Errorf("live neighbor changed at %s", k)
				}
				if rows := k.rows(t, w.pool, parents[1]); rows != recent[k] {
					t.Errorf("59-day parent/child audit changed at %s", k)
				}
			}
			if parent == "projects" {
				for k, before := range siblingRows {
					if k.rows(t, w.pool, sibling) != before {
						t.Errorf("same-workspace sibling changed at %s", k)
					}
				}
				var after string
				if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT jsonb_agg(to_jsonb(d) ORDER BY id)::text FROM draft_issues d WHERE project_id IS NULL AND workspace_id=(SELECT workspace_id FROM projects WHERE id=$1)", sibling).Scan(&after); err != nil || after != looseDrafts {
					t.Fatalf("unassigned drafts changed: %v", err)
				}
			}
			for k, ids := range descendants {
				if rows := k.asText(t, w.pool, ids); rows != "" {
					t.Errorf("issue FK chain survived at %s: %s", k, rows)
				}
			}
			if after := tableRows(t, w.pool, func(name string) bool { return name != "public.users" && name != "public.profiles" }); !reflect.DeepEqual(accounts, after) {
				t.Fatal("parent purge changed users/profiles")
			}
			before := registrationRows(t, w.pool)
			if _, err := drainPurge(retentionPurge(w, at), pgtest.Soon(t)); err != nil {
				t.Fatal(err)
			}
			if registrationRows(t, w.pool) != before {
				t.Fatal("repeat parent purge changed survivors")
			}
			t.Logf("%s CASCADE: %d parent FK endpoints and %d issue FK endpoints empty; 59d and live neighbors/account rows unchanged", parent, len(recorded), len(descendants))
		})
	}
}
