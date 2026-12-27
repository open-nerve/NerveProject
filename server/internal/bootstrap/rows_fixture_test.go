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

// insertWebhook writes a webhook of workspace, made and last changed by owner,
// whose secret is as long as a sealed one and opens with no key.
func insertWebhook(t testing.TB, db rowWriter, id, workspace, owner uuid.UUID, url string, more ...columns) {
	t.Helper()
	now := time.Now()
	insertRow(t, db, "webhooks", columns{"id": id, "workspace_id": workspace, "url": url, "secret_ciphertext": slices.Repeat([]byte{1}, 80),
		"secret_key_id": slices.Repeat([]byte{0xab}, 16), "owner_id": owner, "created_by_id": owner, "updated_by_id": owner, "created_at": now, "updated_at": now}, more)
}
