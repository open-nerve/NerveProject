package postgresadapter_test

import (
	"context"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

// A webhook render's rows (M8 P2c spec 2.9): a work item's workspace, project and creator, archived or not, deleted
// or not, and whether it is deleted; a comment's are those of its work item, whose row decides on it (M8 design
// 3.6's table) — its creator, not the comment's — and it is deleted when it or its work item is. One whose project
// is deleted is still read: the Authorizer, not the row, refuses it. One not there, purged too, is not found.
func TestWebhookRows(t *testing.T) {
	s, pool := newStore(t)
	alice, bob := newAccount(t, pool, "render-alice@corp.com"), newAccount(t, pool, "render-bob@corp.com")
	acme := newWorkspace(t, pool, "render")
	web, ops := newProject(t, pool, acme, "WEB"), newProject(t, pool, acme, "OPS")
	live, shelved, gone, unknown, far := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	newIssue(t, pool, web, live, 1, alice)
	newIssue(t, pool, web, shelved, 2, alice)
	newIssue(t, pool, web, gone, 3, bob)
	newIssue(t, pool, web, unknown, 4, alice)
	newIssue(t, pool, ops, far, 1, bob)
	exec(t, pool, "UPDATE issues SET archived_at = now() WHERE id = $1", shelved)
	exec(t, pool, "UPDATE issues SET deleted_at = now() WHERE id = $1", gone)
	exec(t, pool, "UPDATE issues SET created_by_id = NULL WHERE id = $1", unknown)
	exec(t, pool, "UPDATE projects SET deleted_at = now() WHERE id = $1", ops.id)
	byBob, deleted, onGone := newRenderComment(t, pool, web, live, bob), newRenderComment(t, pool, web, live, alice), newRenderComment(t, pool, web, gone, bob)
	exec(t, pool, "UPDATE issue_comments SET deleted_at = now() WHERE id = $1", deleted)
	ctx := context.Background()
	row := func(r app.WebhookRow, found bool, err error) func(want app.WebhookRow, wantFound bool) {
		return func(want app.WebhookRow, wantFound bool) {
			t.Helper()
			if err != nil || found != wantFound || !sameRow(r, want) {
				t.Errorf("row = %+v, %t, %v; want %+v, %t", r, found, err, want, wantFound)
			}
		}
	}
	at := func(p project, issue uuid.UUID, creator *uuid.UUID, deleted bool) app.WebhookRow {
		return app.WebhookRow{WorkspaceID: p.workspace, ProjectID: p.id, IssueID: issue, CreatedByID: creator, Deleted: deleted}
	}
	row(s.WebhookIssueRow(ctx, live))(at(web, live, &alice, false), true)
	row(s.WebhookIssueRow(ctx, shelved))(at(web, shelved, &alice, false), true)
	row(s.WebhookIssueRow(ctx, gone))(at(web, gone, &bob, true), true)
	row(s.WebhookIssueRow(ctx, unknown))(at(web, unknown, nil, false), true)
	row(s.WebhookIssueRow(ctx, far))(at(ops, far, &bob, false), true)
	row(s.WebhookIssueRow(ctx, uuid.NewV7()))(app.WebhookRow{}, false)
	row(s.WebhookCommentRow(ctx, byBob))(at(web, live, &alice, false), true)
	row(s.WebhookCommentRow(ctx, deleted))(at(web, live, &alice, true), true)
	row(s.WebhookCommentRow(ctx, onGone))(at(web, gone, &bob, true), true)
	row(s.WebhookCommentRow(ctx, live))(app.WebhookRow{}, false)
	exec(t, pool, "DELETE FROM issue_comments WHERE id = $1", byBob)
	row(s.WebhookCommentRow(ctx, byBob))(app.WebhookRow{}, false)
}

// The rows are read in the transaction ctx carries (M8 P2c spec R6, re-106 m6): in a read-only snapshot, a work item
// and a comment deleted by another transaction since are read as the snapshot has them, undeleted, so that the row,
// the decision and the full read of a render see one snapshot.
func TestWebhookRowsReadInTheTransactionCtxCarries(t *testing.T) {
	s, pool := newStore(t)
	alice := newAccount(t, pool, "render-snapshot@corp.com")
	web := newProject(t, pool, newWorkspace(t, pool, "render-snapshot"), "WEB")
	item := uuid.NewV7()
	newIssue(t, pool, web, item, 1, alice)
	comment := newRenderComment(t, pool, web, item, alice)
	snapshot := postgres.NewTxManager(pool, 5*time.Second, postgres.ReadOnlySnapshot())
	err := snapshot.WithinTx(context.Background(), func(ctx context.Context) error {
		undeleted := func(when string) {
			t.Helper()
			if issue, found, err := s.WebhookIssueRow(ctx, item); err != nil || !found || issue.Deleted {
				t.Errorf("%s: work item %+v, %t, %v; want undeleted, as the snapshot has it", when, issue, found, err)
			}
			if c, found, err := s.WebhookCommentRow(ctx, comment); err != nil || !found || c.Deleted {
				t.Errorf("%s: comment %+v, %t, %v; want undeleted, as the snapshot has it", when, c, found, err)
			}
		}
		undeleted("first read")
		exec(t, pool, "UPDATE issues SET deleted_at = now() WHERE id = $1", item)
		undeleted("after another transaction deleted the work item")
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if issue, _, err := s.WebhookIssueRow(context.Background(), item); err != nil || !issue.Deleted {
		t.Fatalf("after the snapshot: %+v, %v; want deleted", issue, err)
	}
}

// newRenderComment inserts a comment by by on the work item issue of p, and answers its id.
func newRenderComment(t *testing.T, pool *pgxpool.Pool, p project, issue, by uuid.UUID) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	exec(t, pool, `INSERT INTO issue_comments (id, workspace_id, project_id, issue_id, actor_id, created_by_id, updated_by_id)
		VALUES ($1, $2, $3, $4, $5, $5, $5)`, id, p.workspace, p.id, issue, by)
	return id
}

// sameRow reports whether a and b are the same row, their creators compared by value.
func sameRow(a, b app.WebhookRow) bool {
	ca, cb := a.CreatedByID, b.CreatedByID
	a.CreatedByID, b.CreatedByID = nil, nil
	return a == b && (ca == nil) == (cb == nil) && (ca == nil || *ca == *cb)
}
