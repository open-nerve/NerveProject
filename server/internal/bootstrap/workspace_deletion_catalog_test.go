package bootstrap

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// keysTo fails on a table under workspaces through projects only, and on
// one under that one, and names both with the tables they hang from; and,
// for projects, on the one under projects only through the other: the
// deletions' checks would see neither's rows.
func TestKeysRefuseATableWithoutItsParent(t *testing.T) {
	t.Parallel()
	pool := openPool(t, pgtest.NewDatabase(t))
	for _, sql := range []string{
		"CREATE TABLE widgets (id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects, deleted_at timestamptz)",
		"CREATE TABLE gadgets (id uuid PRIMARY KEY, widget_id uuid NOT NULL REFERENCES widgets, deleted_at timestamptz)",
	} {
		if _, err := pool.Exec(context.Background(), sql); err != nil {
			t.Fatal(err)
		}
	}
	for parent, want := range map[string]string{
		"workspaces": "gadgets (through widgets); widgets (through projects): under workspaces with no foreign key to workspaces of its own, " +
			"so no check here sees its rows: add workspace_id, or extend the guard",
		"projects": "gadgets (through widgets): under projects with no foreign key to projects of its own, " +
			"so no check here sees its rows: add project_id, or extend the guard",
	} {
		if failed := fatalOf(func(tb testing.TB) { keysTo(tb, pool, parent) }); failed != want {
			t.Errorf("keysTo(%s) with widgets and gadgets: failed with %q, want %q", parent, failed, want)
		}
	}
}

func TestKeysRefuseUnknownIssueDescendants(t *testing.T) {
	t.Parallel()
	pool := openPool(t, pgtest.NewDatabase(t))
	for _, stmt := range []string{
		"CREATE TABLE issue_widgets(id uuid PRIMARY KEY,issue_id uuid NOT NULL REFERENCES issues)",
		"CREATE TABLE issue_gadgets(id uuid PRIMARY KEY,widget_id uuid NOT NULL REFERENCES issue_widgets)",
	} {
		if _, err := pool.Exec(context.Background(), stmt); err != nil {
			t.Fatal(err)
		}
	}
	failed := fatalOf(func(tb testing.TB) { keysTo(tb, pool, "issues") })
	want := "issue_gadgets (through issue_widgets): under issues with no foreign key to issues of its own, so no check here sees its rows: add issue_id, or extend the guard"
	if failed != want {
		t.Fatalf("unknown issue chain: %q, want %q", failed, want)
	}
}
func TestKeysRequireExactCommentReactionEndpoints(t *testing.T) {
	t.Parallel()
	for _, stmt := range []string{
		"ALTER TABLE issue_comments ADD UNIQUE(actor_id); ALTER TABLE comment_reactions DROP CONSTRAINT comment_reactions_comment_id_fkey; ALTER TABLE comment_reactions ADD FOREIGN KEY(comment_id) REFERENCES issue_comments(actor_id)",
		"ALTER TABLE issues ADD UNIQUE(created_by_id); ALTER TABLE issue_comments DROP CONSTRAINT issue_comments_issue_id_fkey; ALTER TABLE issue_comments ADD FOREIGN KEY(issue_id) REFERENCES issues(created_by_id)",
	} {
		t.Run(stmt, func(t *testing.T) {
			pool := openPool(t, pgtest.NewDatabase(t))
			if _, err := pool.Exec(context.Background(), stmt); err != nil {
				t.Fatal(err)
			}
			failed := fatalOf(func(tb testing.TB) { keysTo(tb, pool, "issues") })
			if !strings.Contains(failed, "unsupported FK endpoints") {
				t.Fatal("accepted a names-only path", failed)
			}
		})
	}
}

// keysTo leaves webhook_logs and webhook_deliveries out of a workspace's
// keys only through each one's exact endpoints (M8 P2c spec §2.7, R15; M8
// P2d spec §2.4, R15): <table>.webhook_id -> webhooks.id ON DELETE CASCADE
// and webhooks.workspace_id -> workspaces.id, one each. For either table,
// another column on either end, SET NULL, a second key to webhooks, or
// another path to the workspace fails; the schema as it is passes, with no
// key of either.
func TestKeysRequireExactWebhookLogEndpoints(t *testing.T) {
	t.Parallel()
	for _, table := range []string{"webhook_logs", "webhook_deliveries"} {
		t.Run(table, func(t *testing.T) {
			fkey := table + "_webhook_id_fkey"
			for _, c := range []struct{ name, stmt, want string }{
				{"another column of webhooks", "ALTER TABLE webhooks ADD UNIQUE(owner_id); ALTER TABLE " + table + " DROP CONSTRAINT " + fkey + "; " +
					"ALTER TABLE " + table + " ADD FOREIGN KEY(webhook_id) REFERENCES webhooks(owner_id) ON DELETE CASCADE", "unsupported FK endpoints"},
				{"SET NULL", "ALTER TABLE " + table + " DROP CONSTRAINT " + fkey + "; " +
					"ALTER TABLE " + table + " ADD FOREIGN KEY(webhook_id) REFERENCES webhooks ON DELETE SET NULL", "unsupported FK endpoints"},
				{"another column of workspaces", "ALTER TABLE workspaces ADD UNIQUE(created_by_id); ALTER TABLE webhooks DROP CONSTRAINT webhooks_workspace_id_fkey; " +
					"ALTER TABLE webhooks ADD FOREIGN KEY(workspace_id) REFERENCES workspaces(created_by_id) ON DELETE CASCADE", "unsupported FK endpoints"},
				{"a second key to webhooks", "ALTER TABLE " + table + " ADD COLUMN mirror_id uuid REFERENCES webhooks ON DELETE CASCADE", "unsupported FK endpoints"},
				{"another path", "ALTER TABLE " + table + " ADD COLUMN project_id uuid REFERENCES projects ON DELETE CASCADE",
					table + " (through projects, webhooks): under workspaces with no foreign key to workspaces of its own, so no check here sees its rows: " +
						"add workspace_id, or extend the guard"},
			} {
				t.Run(c.name, func(t *testing.T) {
					pool := openPool(t, pgtest.NewDatabase(t))
					if _, err := pool.Exec(context.Background(), c.stmt); err != nil {
						t.Fatal(err)
					}
					if failed := fatalOf(func(tb testing.TB) { keysTo(tb, pool, "workspaces") }); !strings.Contains(failed, c.want) {
						t.Fatalf("keysTo(workspaces) failed with %q, want %q", failed, c.want)
					}
				})
			}
			t.Run("the schema", func(t *testing.T) {
				keys := keysTo(t, openPool(t, pgtest.NewDatabase(t)), "workspaces")
				if !slices.Contains(keys, foreignKey{"workspaces", "webhooks", "workspace_id"}) ||
					slices.ContainsFunc(keys, func(k foreignKey) bool { return k.table == table }) {
					t.Fatalf("keys = %v; want webhooks.workspace_id and nothing of %s", keys, table)
				}
			})
		})
	}
}

// seedIssueLinks gives issue a live link and one deleted earlier: the guard
// asks for both of each table. Written directly, they start no crawl.
func seedIssueLinks(t testing.TB, pool *pgxpool.Pool, issue, by uuid.UUID) {
	t.Helper()
	for _, gone := range []bool{false, true} {
		if tag, err := pool.Exec(pgtest.Soon(t), `INSERT INTO issue_links(id,workspace_id,project_id,issue_id,url,created_by_id,updated_by_id,deleted_at)
   SELECT $1,workspace_id,project_id,id,$3,$4,$4,CASE WHEN $5 THEN now()-interval '1 hour' END FROM issues WHERE id=$2`,
			uuid.NewV7(), issue, fmt.Sprintf("http://169.254.169.254/%t", gone), by, gone); err != nil || tag.RowsAffected() != 1 {
			t.Fatalf("seed links of %s: %d rows, %v; want 1", issue, tag.RowsAffected(), err)
		}
	}
}

// seedIssueDrafts gives project's workspace a live draft and one deleted
// earlier, as the guard asks of each table, in project and in none: with those of
// a project alone, the workspace's deletion would pass by way of its projects'.
func seedIssueDrafts(t testing.TB, pool *pgxpool.Pool, project, by uuid.UUID) {
	t.Helper()
	for _, loose := range []bool{false, true} {
		for _, gone := range []bool{false, true} {
			if tag, err := pool.Exec(pgtest.Soon(t), `INSERT INTO draft_issues(id,workspace_id,project_id,created_by_id,updated_by_id,deleted_at)
    SELECT $1,workspace_id,CASE WHEN $4 THEN NULL ELSE id END,$3,$3,CASE WHEN $5 THEN now()-interval '1 hour' END FROM projects WHERE id=$2`, uuid.NewV7(), project, by, loose, gone); err != nil || tag.RowsAffected() != 1 {
				t.Fatalf("seed drafts of %s: %d rows, %v; want 1", project, tag.RowsAffected(), err)
			}
		}
	}
}
