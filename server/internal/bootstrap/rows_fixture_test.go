package bootstrap

import (
	"context"
	"crypto/sha256"
	"fmt"
	"maps"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The rows a test writes itself, where no app runs or where no request leaves
// such a row: a function a table, with what the table asks of every row and
// whatever else the test wants of this one (columns). A test through the app
// makes its rows through the API (issueWorld); one of a deletion writes every
// table under its parent (seedProject, seedIssues).

// rowWriter is a pool, a connection or a transaction.
type rowWriter interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

// columns are values of a row by their columns' names.
type columns map[string]any

// insertRow writes one row of table: row, and more over it.
func insertRow(t testing.TB, db rowWriter, table string, row columns, more []columns) {
	t.Helper()
	for _, m := range more {
		maps.Copy(row, m)
	}
	names := slices.Sorted(maps.Keys(row))
	into, places, values := make([]string, len(names)), make([]string, len(names)), make([]any, len(names))
	for i, name := range names {
		into[i], places[i], values[i] = pgx.Identifier{name}.Sanitize(), fmt.Sprintf("$%d", i+1), row[name]
	}
	sql := "INSERT INTO " + table + " (" + strings.Join(into, ", ") + ") VALUES (" + strings.Join(places, ", ") + ")"
	if _, err := db.Exec(pgtest.Soon(t), sql, values...); err != nil {
		t.Fatalf("a row of %s: %v", table, err)
	}
}

// insertUser writes an account of name, <name>@example.com, which no password
// signs in to.
func insertUser(t testing.TB, db rowWriter, id uuid.UUID, name string, more ...columns) {
	t.Helper()
	insertRow(t, db, "users", columns{"id": id, "email": strings.ToLower(name) + "@example.com", "password": "x", "display_name": name}, more)
}

// insertSession writes a session of user that ends at expires.
func insertSession(t testing.TB, db rowWriter, id, user uuid.UUID, expires time.Time, more ...columns) {
	t.Helper()
	hash := sha256.Sum256(id[:])
	insertRow(t, db, "auth_sessions", columns{"id": id, "user_id": user, "token_hash": hash[:], "expires_at": expires}, more)
}

// insertWorkspace writes a workspace of name, its slug the name in lower case.
func insertWorkspace(t testing.TB, db rowWriter, id uuid.UUID, name string, more ...columns) {
	t.Helper()
	insertRow(t, db, "workspaces", columns{"id": id, "name": name, "slug": strings.ToLower(name)}, more)
}

// insertWorkspaceMember writes user's membership of workspace.
func insertWorkspaceMember(t testing.TB, db rowWriter, workspace, user uuid.UUID, role shared.Role, more ...columns) {
	t.Helper()
	insertRow(t, db, "workspace_members", columns{"id": uuid.NewV7(), "workspace_id": workspace, "member_id": user, "role": int(role)}, more)
}

// insertProject writes a project of workspace, its name its identifier.
func insertProject(t testing.TB, db rowWriter, id, workspace uuid.UUID, identifier string, more ...columns) {
	t.Helper()
	insertRow(t, db, "projects", columns{"id": id, "workspace_id": workspace, "name": identifier, "identifier": identifier}, more)
}

// insertProjectMember writes user's membership of project.
func insertProjectMember(t testing.TB, db rowWriter, workspace, project, user uuid.UUID, role shared.Role, more ...columns) {
	t.Helper()
	insertRow(t, db, "project_members", columns{"id": uuid.NewV7(), "workspace_id": workspace, "project_id": project, "member_id": user, "role": int(role)}, more)
}

// insertState writes a state of project, in the backlog.
func insertState(t testing.TB, db rowWriter, id, workspace, project uuid.UUID, name string, more ...columns) {
	t.Helper()
	insertRow(t, db, "states", columns{"id": id, "workspace_id": workspace, "project_id": project, "name": name, "color": "#60646C"}, more)
}

// issuePlace is where a work item is.
type issuePlace struct{ workspace, project, state uuid.UUID }

// insertIssue writes the work item number sequence of p's project.
func insertIssue(t testing.TB, db rowWriter, id uuid.UUID, p issuePlace, sequence int, name string, more ...columns) {
	t.Helper()
	insertRow(t, db, "issues", columns{"id": id, "workspace_id": p.workspace, "project_id": p.project, "state_id": p.state, "sequence_id": sequence, "name": name}, more)
}

// itemPlace is a work item where it is, for the rows under it.
type itemPlace struct{ workspace, project, issue uuid.UUID }

// placeOf is where the work item issue is.
func placeOf(t testing.TB, pool *pgxpool.Pool, issue uuid.UUID) itemPlace {
	t.Helper()
	p := itemPlace{issue: issue}
	if err := pool.QueryRow(pgtest.Soon(t), "SELECT workspace_id, project_id FROM issues WHERE id = $1", issue).Scan(&p.workspace, &p.project); err != nil {
		t.Fatalf("where the work item %s is: %v", issue, err)
	}
	return p
}

// under is a row of a table under p's work item.
func (p itemPlace) under() columns {
	return columns{"id": uuid.NewV7(), "workspace_id": p.workspace, "project_id": p.project, "issue_id": p.issue}
}

// insertIssueAssignee assigns p's work item to user.
func insertIssueAssignee(t testing.TB, db rowWriter, p itemPlace, user uuid.UUID, more ...columns) {
	t.Helper()
	insertRow(t, db, "issue_assignees", p.under(), append([]columns{{"assignee_id": user}}, more...))
}

// insertIssueSubscriber subscribes user to p's work item.
func insertIssueSubscriber(t testing.TB, db rowWriter, p itemPlace, user uuid.UUID, more ...columns) {
	t.Helper()
	insertRow(t, db, "issue_subscribers", p.under(), append([]columns{{"subscriber_id": user}}, more...))
}

// insertIssueLabel puts label on p's work item.
func insertIssueLabel(t testing.TB, db rowWriter, p itemPlace, label uuid.UUID, more ...columns) {
	t.Helper()
	insertRow(t, db, "issue_labels", p.under(), append([]columns{{"label_id": label}}, more...))
}

// insertIssueLink writes a link of p's work item to url: written so, it
// starts no crawl.
func insertIssueLink(t testing.TB, db rowWriter, p itemPlace, url string, more ...columns) {
	t.Helper()
	insertRow(t, db, "issue_links", p.under(), append([]columns{{"url": url}}, more...))
}

// insertIssueRelation relates p's work item to related, as the stored type
// kind (M4 design 3.10).
func insertIssueRelation(t testing.TB, db rowWriter, p itemPlace, related uuid.UUID, kind string, more ...columns) {
	t.Helper()
	insertRow(t, db, "issue_relations", p.under(), append([]columns{{"related_issue_id": related, "relation_type": kind}}, more...))
}

// insertIssueComment writes an empty comment of actor's on p's work item.
func insertIssueComment(t testing.TB, db rowWriter, id uuid.UUID, p itemPlace, actor uuid.UUID, more ...columns) {
	t.Helper()
	insertRow(t, db, "issue_comments", p.under(), append([]columns{{"id": id, "actor_id": actor}}, more...))
}

// insertLabel writes a label of project.
func insertLabel(t testing.TB, db rowWriter, id, workspace, project uuid.UUID, name string, more ...columns) {
	t.Helper()
	insertRow(t, db, "labels", columns{"id": id, "workspace_id": workspace, "project_id": project, "name": name}, more)
}

// insertCycle writes a cycle of project without dates, a draft.
func insertCycle(t testing.TB, db rowWriter, id, workspace, project uuid.UUID, name string, more ...columns) {
	t.Helper()
	insertRow(t, db, "cycles", columns{"id": id, "workspace_id": workspace, "project_id": project, "name": name}, more)
}

// insertModule writes a module of project.
func insertModule(t testing.TB, db rowWriter, id, workspace, project uuid.UUID, name string, more ...columns) {
	t.Helper()
	insertRow(t, db, "modules", columns{"id": id, "workspace_id": workspace, "project_id": project, "name": name}, more)
}

// insertAPIToken writes a personal access token of user, which no request can
// give: its secret is not known.
func insertAPIToken(t testing.TB, db rowWriter, user uuid.UUID, label string, more ...columns) {
	t.Helper()
	id := uuid.NewV7()
	hash := sha256.Sum256(id[:])
	insertRow(t, db, "api_tokens", columns{"id": id, "user_id": user, "token_hash": hash[:], "label": label}, more)
}

// insertWebhook writes a webhook of workspace, made and last changed by owner,
// whose secret is as long as a sealed one and opens with no key.
func insertWebhook(t testing.TB, db rowWriter, id, workspace, owner uuid.UUID, url string, more ...columns) {
	t.Helper()
	now := time.Now()
	insertRow(t, db, "webhooks", columns{"id": id, "workspace_id": workspace, "url": url, "secret_ciphertext": slices.Repeat([]byte{1}, 80),
		"secret_key_id": slices.Repeat([]byte{0xab}, 16), "owner_id": owner, "created_by_id": owner, "updated_by_id": owner, "created_at": now, "updated_at": now}, more)
}

// insertDraft writes an empty draft of owner's in workspace, of no project.
func insertDraft(t testing.TB, db rowWriter, id, workspace, owner uuid.UUID, more ...columns) {
	t.Helper()
	insertRow(t, db, "draft_issues", columns{"id": id, "workspace_id": workspace, "created_by_id": owner}, more)
}

// insertFavorite writes a favorite of owner's in workspace, of kind, made and
// last changed by him now; what it is of, or a folder's name, is more's.
func insertFavorite(t testing.TB, db rowWriter, id, workspace, owner uuid.UUID, kind string, more ...columns) {
	t.Helper()
	now := time.Now()
	insertRow(t, db, "user_favorites", columns{"id": id, "workspace_id": workspace, "user_id": owner, "entity_type": kind, "sequence": 65535,
		"created_by_id": owner, "updated_by_id": owner, "created_at": now, "updated_at": now}, more)
}

// notedIssue is the work item a notification is of, as its row keeps it:
// where it is, who made it, nil when that is not known, and its snapshot.
type notedIssue struct {
	workspace, project, issue uuid.UUID
	creator                   *uuid.UUID
	snapshot                  map[string]any
}

// readNotedIssue is the work item issue as its notifications keep it.
func readNotedIssue(t testing.TB, pool *pgxpool.Pool, issue uuid.UUID) notedIssue {
	t.Helper()
	of := notedIssue{issue: issue}
	if err := pool.QueryRow(pgtest.Soon(t), `SELECT i.workspace_id, i.project_id, i.created_by_id, jsonb_build_object('id', i.id, 'name', i.name,
			'sequence_id', i.sequence_id, 'identifier', p.identifier, 'state_name', s.name, 'state_group', s."group")
		FROM issues i JOIN projects p ON p.id = i.project_id JOIN states s ON s.id = i.state_id WHERE i.id = $1`, issue).
		Scan(&of.workspace, &of.project, &of.creator, &of.snapshot); err != nil {
		t.Fatalf("the work item %s of a notification: %v", issue, err)
	}
	return of
}

// insertNotification writes an unread notification of the work item of for
// receiver, of now, nerve's own to a subscriber: an automatic archive's.
func insertNotification(t testing.TB, db rowWriter, id, receiver uuid.UUID, of notedIssue, more ...columns) {
	t.Helper()
	now := time.Now()
	insertRow(t, db, "notifications", columns{"id": id, "workspace_id": of.workspace, "project_id": of.project, "receiver_id": receiver, "issue_id": of.issue,
		"issue_created_by_id": of.creator, "sender": "subscribed", "event_id": uuid.NewV7(), "change_seq": 0, "created_at": now, "updated_at": now,
		"data": map[string]any{"issue": of.snapshot, "change": map[string]any{"field": "archived_at", "verb": "updated", "new_value": "archive"}}}, more)
}

// deletedAs are the columns of a row that went with its parent, the row id of
// table, when it is deleted: at its instant and by its deleter, as the
// parent's deletion deletes the rows under it. None while it is not.
func deletedAs(t testing.TB, pool *pgxpool.Pool, table string, id uuid.UUID) columns {
	t.Helper()
	var at *time.Time
	var by *uuid.UUID
	if err := pool.QueryRow(pgtest.Soon(t), "SELECT deleted_at, updated_by_id FROM "+table+" WHERE id = $1", id).Scan(&at, &by); err != nil {
		t.Fatalf("the deletion of %s of %s: %v", id, table, err)
	}
	if at == nil {
		return columns{}
	}
	return columns{"created_at": at, "updated_at": at, "deleted_at": at, "updated_by_id": by}
}

// projectsWorkspace is the workspace of project.
func projectsWorkspace(t testing.TB, pool *pgxpool.Pool, project uuid.UUID) uuid.UUID {
	t.Helper()
	var workspace uuid.UUID
	if err := pool.QueryRow(pgtest.Soon(t), "SELECT workspace_id FROM projects WHERE id = $1", project).Scan(&workspace); err != nil {
		t.Fatalf("the workspace of the project %s: %v", project, err)
	}
	return workspace
}
