package postgresadapter_test

import (
	"context"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge/purgetest"
)

// A row under a work item hangs from a live one, so that nothing takes it
// along.
func TestIssuePurgeAllTables(t *testing.T) {
	for _, st := range batchStatements {
		t.Run(st.table, func(t *testing.T) {
			_, pool := newStore(t)
			by := newAccount(t, pool, "purge@corp.com")
			p := newProject(t, pool, newWorkspace(t, pool, "purge"), "PURGE")
			parent := uuid.NewV7()
			newIssue(t, pool, p, parent, 1, by)
			purgetest.Table{Name: st.table, Pool: pool, Tx: postgres.NewTxManager(pool, time.Second), Purger: issue.Provide(pool, nil).Purger, Now: now,
				Insert: func(n int, deleted *time.Time) {
					st.insert(t, pool, p, parent, purgetest.ID(n), by, n)
					if deleted != nil {
						exec(t, pool, "UPDATE "+st.table+" SET deleted_at=$2 WHERE id=$1", purgetest.ID(n), *deleted)
					}
				}}.Check(t)
		})
	}
	t.Run("child order and cascades", testIssuePurgeGraph)
	t.Run("workspace drafts cutoff", func(t *testing.T) {
		_, pool := newStore(t)
		ctx := context.Background()
		by := newAccount(t, pool, "loose@corp.com")
		workspace := newWorkspace(t, pool, "loose")
		cutoff, old, recent := now.Add(-60*24*time.Hour), now.Add(-61*24*time.Hour), now.Add(-59*24*time.Hour)
		for _, row := range []struct {
			n  int
			at *time.Time
		}{{30, &old}, {10, &old}, {20, &cutoff}, {40, &recent}, {50, nil}} {
			workspaceDraft(t, pool, purgetest.ID(row.n), workspace, by, row.at)
		}
		if count, err := purgetest.All(ctx, issue.Provide(pool, nil).Purger, cutoff, 1); err != nil || count != 2 {
			t.Fatalf("workspace-only drafts=%d,%v; want 2", count, err)
		}
		var ids []uuid.UUID
		if err := pool.QueryRow(ctx, "SELECT array_agg(id ORDER BY id) FROM draft_issues").Scan(&ids); err != nil || !slices.Equal(ids, []uuid.UUID{purgetest.ID(20), purgetest.ID(40), purgetest.ID(50)}) {
			t.Fatalf("workspace draft controls=%v,%v; want 20,40,50", ids, err)
		}
	})
}

// workspaceDraft writes a draft of no project, deleted at deleted, live when
// it is nil.
func workspaceDraft(t *testing.T, pool *pgxpool.Pool, id, workspace, by uuid.UUID, deleted *time.Time) {
	t.Helper()
	exec(t, pool, "INSERT INTO draft_issues(id,workspace_id,created_by_id,deleted_at) VALUES($1,$2,$3,$4)", id, workspace, by, deleted)
}

func testIssuePurgeGraph(t *testing.T) {
	_, pool := newStore(t)
	ctx := context.Background()
	by := newAccount(t, pool, "graph@corp.com")
	p := newProject(t, pool, newWorkspace(t, pool, "graph"), "GRAPH")
	cutoff, old, recent := now.Add(-60*24*time.Hour), now.Add(-61*24*time.Hour), now.Add(-59*24*time.Hour)
	root, mid, leaf, live := purgetest.ID(90), purgetest.ID(91), purgetest.ID(92), purgetest.ID(93)
	for n, id := range []uuid.UUID{root, mid, leaf, live} {
		newIssue(t, pool, p, id, n+1, by)
	}
	exec(t, pool, "UPDATE issues SET parent_id=$2 WHERE id=$1", mid, root)
	exec(t, pool, "UPDATE issues SET parent_id=$2 WHERE id=$1", leaf, mid)
	// Old root has a recent descendant: only root's direct DELETE is counted.
	exec(t, pool, "UPDATE issues SET deleted_at=$2 WHERE id=$1", root, old)
	exec(t, pool, "UPDATE issues SET deleted_at=$2 WHERE id=ANY($1)", []uuid.UUID{mid, leaf}, recent)
	for n, st := range batchStatements {
		if st.table == "issues" {
			continue
		}
		id := purgetest.ID(100 + n)
		st.insert(t, pool, p, root, id, by, n)
		exec(t, pool, "UPDATE "+st.table+" SET deleted_at=$2 WHERE id=$1", id, old)
	}
	// An explicit old comment and its old reaction must both count directly.
	exec(t, pool, "UPDATE issue_comments SET deleted_at=$2 WHERE issue_id=$1", root, old)
	// comment_reactions' fixture creates an additional comment.
	// Opposite direction and all stored relation kinds are independently eligible.
	for n, kind := range []string{"blocked_by", "duplicate", "relates_to"} {
		id := purgetest.ID(150 + n)
		newRelation(t, pool, p, live, root, id, kind, by)
		exec(t, pool, "UPDATE issue_relations SET deleted_at=$2 WHERE id=$1", id, old)
	}
	// Workspace-only draft is not reachable through an issue or project purge.
	workspaceDraft(t, pool, purgetest.ID(160), p.workspace, by, &old)
	// 15 owned child rows + the reaction fixture's extra comment + 3 reverse
	// relations + 1 workspace-only draft + 1 root; recent descendants cascade,
	// and so do the cycle and intake fixtures' work items under root
	// (aCycleRow, anIntakeRow), whose old cycle and intake rows count
	// directly only when cycle_issues and intake_issues go before issues.
	const wantDirect = 21
	if count, err := purgetest.All(ctx, issue.Provide(pool, nil).Purger, cutoff, 1); err != nil || count != wantDirect {
		t.Fatalf("graph direct count=%d,%v; want %d", count, err, wantDirect)
	}
	var remaining []uuid.UUID
	rows, err := pool.Query(ctx, "SELECT id FROM issues ORDER BY id")
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		remaining = append(remaining, id)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	// aRelation adds a live peer outside the purged parent chain.
	if !slices.Contains(remaining, live) || slices.Contains(remaining, mid) || slices.Contains(remaining, leaf) || len(remaining) != 2 {
		t.Fatalf("cascade survivors=%v; want live and relation peer", remaining)
	}
}
