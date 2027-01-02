package bootstrap

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// The role nerve serves with when another role owns the tables and runs the
// migrations (README "部署"): a login role in the group role nerve_runtime,
// which deploy/runtime-grants.sql grants to. These tests run nerve on such a
// role, and hold the file to every relation and function of the schema.

func applyRuntimeGrants(t *testing.T, owner *pgxpool.Pool) {
	t.Helper()
	grants, err := os.ReadFile(grantsFile())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := owner.Exec(pgtest.Soon(t), string(grants)); err != nil {
		t.Fatalf("run deploy/runtime-grants.sql as the owner: %v", err)
	}
}

// grantsFile is deploy/runtime-grants.sql, found from this file, three
// directories below the repository root (tests run without -trimpath).
func grantsFile() string {
	_, file, _, _ := runtime.Caller(0)
	return filepath.Join(filepath.Dir(file), "..", "..", "..", "deploy", "runtime-grants.sql")
}

// nerve serves on the role: ready, River's jobs run (the session cleanup
// completes as the app starts; the automatic archival and the freeze of a
// cycle's progress write as it serves), and River's daily reindex goes
// through, as River runs it, index by index.
func TestTheRuntimeRoleServesWithTheGrantsFile(t *testing.T) {
	alone(t, changesRoles)
	roles := newSplitRoles(t)
	ctx := context.Background()
	user, expired, live := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	insertUser(t, roles.owner, user, "runtime")
	insertSession(t, roles.owner, expired, user, time.Now().Add(-time.Minute))
	insertSession(t, roles.owner, live, user, time.Now().Add(time.Hour))
	var logs lockedBuffer
	cfg := testConfig(t, roles.serverURL, false)
	everySchedule(&cfg)
	cfg.Issue.AutoArchiveInterval = time.Second
	cfg.Issue.TrimVersionsInterval = time.Second
	cfg.Planning.FreezeInterval = time.Second
	base := startAppLogging(t, cfg, migrations.FS(), slog.New(slog.NewTextHandler(&logs, nil)))

	if status, p := getReadyz(t, base); status != 200 {
		t.Errorf("/readyz = %d %+v, want 200", status, p)
	}
	for deadline := time.Now().Add(15 * time.Second); cleanupRuns(t, roles.owner) == 0; time.Sleep(50 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatalf("the session cleanup did not run as %s; logs:\n%s", roles.serverName, logs.String())
		}
	}
	if sessionExists(t, roles.owner, expired) || !sessionExists(t, roles.owner, live) {
		t.Errorf("after the cleanup: expired session left %v, live one left %v; want only the live one",
			sessionExists(t, roles.owner, expired), sessionExists(t, roles.owner, live))
	}
	assertRuntimeAutoArchive(t, roles, base, &logs)
	assertRuntimeFreeze(t, roles, base, &logs)
	if all := logs.String(); !strings.Contains(all, `msg="jobs started"`) || strings.Contains(all, "permission denied") {
		t.Errorf("logs want jobs started and no permission denied:\n%s", all)
	}
	for _, index := range river.ReindexerIndexNamesDefault() {
		if _, err := roles.server.Exec(ctx, "REINDEX INDEX CONCURRENTLY "+pgx.Identifier{index}.Sanitize()); err != nil {
			t.Errorf("REINDEX INDEX CONCURRENTLY %s as %s: %v", index, roles.serverName, err)
		}
	}
}

// So do the administrator's commands, which read the same configuration as
// nerve serve: they look at the database's version, and then write.
func TestTheRuntimeRoleRunsTheAdministratorsCommands(t *testing.T) {
	alone(t, changesRoles)
	cfg := testConfig(t, newSplitRoles(t).serverURL, false)
	if err := Users(t.Context(), cfg, io.Discard, io.Discard, CreateUser("ann@example.com", "Tr0ub4dor&3")); err != nil {
		t.Fatalf("nerve users create = %v", err)
	}
	if err := Workspaces(t.Context(), cfg, io.Discard, io.Discard, CreateWorkspace("acme", "Acme", "ann@example.com")); err != nil {
		t.Errorf("nerve workspaces create = %v", err)
	}
}

// Every table, view, materialized view, sequence and function the
// migrations leave in the schema public has its grant, and no more: a
// migration that adds one fails here until deploy/runtime-grants.sql grants
// it. The runtime role reads and writes every table but goose's record,
// which it only reads. OAuth clients and limits are immutable. Guards
// survive a role change or a leave. It reads views, uses sequences of the
// tables it writes; it may reindex River's jobs; it runs the functions,
// River's river_job_state_in_bitmask among them, which it may through
// PUBLIC's default EXECUTE. Types are left to PUBLIC's default USAGE.
func TestTheGrantsFileCoversEveryRelationAndFunction(t *testing.T) {
	alone(t, changesRoles)
	roles := newSplitRoles(t)
	rows, err := roles.owner.Query(context.Background(), `
		SELECT c.relname, c.relkind::text,
		       CASE WHEN c.relkind = 'S' THEN ARRAY[has_sequence_privilege($1, c.oid, 'USAGE'),
		                       has_sequence_privilege($1, c.oid, 'SELECT'), has_sequence_privilege($1, c.oid, 'UPDATE')]
		            ELSE ARRAY[has_table_privilege($1, c.oid, 'SELECT'), has_table_privilege($1, c.oid, 'INSERT'),
		                       has_table_privilege($1, c.oid, 'UPDATE'), has_table_privilege($1, c.oid, 'DELETE'),
		                       has_table_privilege($1, c.oid, 'TRUNCATE'), has_table_privilege($1, c.oid, 'REFERENCES'),
		                       has_table_privilege($1, c.oid, 'TRIGGER'), has_table_privilege($1, c.oid, 'MAINTAIN')] END
		  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		 WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'S')
		UNION ALL
		SELECT p.oid::regprocedure::text, 'f', ARRAY[has_function_privilege($1, p.oid, 'EXECUTE')]
		  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
		 WHERE n.nspname = 'public'
		 ORDER BY 1`, roles.serverName)
	if err != nil {
		t.Fatal(err)
	}
	privileges := map[string][]string{
		"S": {"USAGE", "SELECT", "UPDATE"},
		"f": {"EXECUTE"},
	}
	tablePrivileges := []string{"SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER", "MAINTAIN"}
	dml := []string{"SELECT", "INSERT", "UPDATE", "DELETE"}
	oauth := map[string][]string{
		"oauth_clients":               {"SELECT", "INSERT"},
		"oauth_project_limits":        {"SELECT", "INSERT"},
		"oauth_workspace_creations":   {"SELECT", "INSERT"},
		"workspace_permission_guards": {"SELECT", "INSERT", "UPDATE"},
		"oauth_browsers":              dml,
		"oauth_interactions":          dml,
		"oauth_proofs":                dml,
		"oauth_grants":                dml,
		"oauth_credentials":           dml,
		"delegation_events":           dml,
		"mcp_choices":                 {"SELECT", "INSERT", "DELETE"},
		"mcp_file_reservations":       {"SELECT", "INSERT"},
		"mcp_operation_keys":          dml,
		"mcp_operations":              dml,
		"notification_mark_batches":   {"SELECT", "INSERT", "DELETE"},
		"mcp_operation_steps":         {"SELECT", "INSERT", "UPDATE"},
	}
	seen := map[string]int{}
	for rows.Next() {
		var name, kind string
		var has []bool
		if err := rows.Scan(&name, &kind, &has); err != nil {
			t.Fatal(err)
		}
		seen[kind]++
		names, ok := privileges[kind]
		if !ok {
			names = tablePrivileges
		}
		var got, want []string
		for i, ok := range has {
			if ok {
				got = append(got, names[i])
			}
		}
		switch {
		case name == "goose_db_version_id_seq":
		case kind == "S":
			want = []string{"USAGE"}
		case kind == "f":
			want = []string{"EXECUTE"}
		case kind == "v", kind == "m", name == "goose_db_version":
			want = []string{"SELECT"}
		case oauth[name] != nil:
			want = oauth[name]
			delete(oauth, name)
		case name == "river_job":
			want = append(slices.Clone(dml), "MAINTAIN")
		default:
			want = dml
		}
		if !slices.Equal(got, want) {
			t.Errorf("%s: %s has %v, want %v: deploy/runtime-grants.sql grants each of them", name, roles.serverName, got, want)
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	for missing := range oauth {
		t.Errorf("missing OAuth relation %s", missing)
	}
	if seen["r"] == 0 || seen["S"] == 0 || seen["f"] == 0 {
		t.Fatalf("the schema public has %v tables (r), sequences (S) and functions (f), want some of each", seen)
	}
}

// Use the running app and its exact login role for every business write. The
// owner only makes the completed item old enough; the worker must update the
// issue and insert the system activity, including a true SQL NULL actor.
func assertRuntimeAutoArchive(t *testing.T, roles splitRoles, base string, logs *lockedBuffer) {
	t.Helper()
	contract := apitest.Load(t)
	token := registerAccount(t, contract, base, "archive-runtime@example.com").AccessToken
	w := issueWorld{contract: contract, base: base, pool: roles.owner, tokens: map[string]string{"alice": token}}
	var created struct {
		ID uuid.UUID `json:"id"`
	}
	decodeAnswer(t, w.send(t, "alice", http.MethodPost, "/api/v0/workspaces", `{"name":"Runtime","slug":"runtime"}`, http.StatusCreated), &created)
	w.acme = created.ID
	w.web = createdProject(t, contract, base, token, "runtime", "Runtime", "RT")
	w.done = stateID(t, roles.owner, w.web, "Done")
	id := w.doneWorkItem(t)
	// Enable the policy only after the fixture is complete, so its first archive
	// is unambiguously the background system write.
	if _, err := roles.owner.Exec(pgtest.Soon(t), "UPDATE issues SET updated_at=now()-interval '40 days' WHERE id=$1", id); err != nil {
		t.Fatal(err)
	}
	w.send(t, "alice", http.MethodPatch, "/api/v0/projects/"+w.web.String(), `{"archive_in":1}`, http.StatusOK)
	tick := time.NewTicker(25 * time.Millisecond)
	defer tick.Stop()
	deadline := time.NewTimer(15 * time.Second)
	defer deadline.Stop()
	for {
		var archived bool
		var activities, nullActors int
		if err := roles.owner.QueryRow(pgtest.Soon(t), `SELECT archived_at IS NOT NULL FROM issues WHERE id=$1`, id).Scan(&archived); err != nil {
			t.Fatal(err)
		}
		if err := roles.owner.QueryRow(pgtest.Soon(t), `SELECT count(*), count(*) FILTER (WHERE actor_id IS NULL AND created_by_id IS NULL AND updated_by_id IS NULL) FROM issue_activities WHERE issue_id=$1 AND field='archived_at' AND new_value='archive'`, id).Scan(&activities, &nullActors); err != nil {
			t.Fatal(err)
		}
		if archived && activities == 1 && nullActors == 1 {
			break
		}
		select {
		case <-tick.C:
		case <-deadline.C:
			t.Fatalf("runtime auto archive as %s: archived=%v activities=%d NULL actors=%d; logs:\n%s", roles.serverName, archived, activities, nullActors, logs.String())
		}
	}
	versions := seedTrimVersions(t, roles.owner, id, "")
	awaitTrimVersions(t, roles.owner, map[uuid.UUID][]uuid.UUID{id: versions[3:]})
	waitForStartupRuns(t, roles.owner, periodicKinds()...)
}

// A zero-project workspace still enqueues its draft task. The deployed role
// runs both the request and the real worker with exact request audit data.
func TestRuntimeRoleDeletesDraftsInWorkspaceWithoutProjects(t *testing.T) {
	alone(t, changesRoles)
	roles := newSplitRoles(t)
	contract := apitest.Load(t)
	base := startApp(t, testConfig(t, roles.serverURL, false), migrations.FS())
	actor := registerAccount(t, contract, base, "actor@example.com").AccessToken
	creator := registerAccount(t, contract, base, "creator@example.com").AccessToken
	actorID, creatorID := accountID(t, contract, base, actor), accountID(t, contract, base, creator)
	for _, slug := range []string{"deleted", "kept"} {
		if code, body := call(t, contract, http.MethodPost, base+"/api/v0/workspaces", actor, `{"name":"Drafts","slug":"`+slug+`"}`); code != http.StatusCreated {
			t.Fatal(code, body)
		}
	}
	var workspace, kept uuid.UUID
	if err := roles.owner.QueryRow(pgtest.Soon(t), "SELECT id FROM workspaces WHERE slug='deleted'").Scan(&workspace); err != nil {
		t.Fatal(err)
	}
	if err := roles.owner.QueryRow(pgtest.Soon(t), "SELECT id FROM workspaces WHERE slug='kept'").Scan(&kept); err != nil {
		t.Fatal(err)
	}
	ids := []uuid.UUID{uuid.NewV7(), uuid.NewV7(), uuid.NewV7()}
	for n, id := range ids {
		w := workspace
		if n == 2 {
			w = kept
		}
		insertDraft(t, roles.owner, id, w, creatorID, columns{"updated_by_id": creatorID})
	}
	var keptBefore string
	if err := roles.owner.QueryRow(pgtest.Soon(t), "SELECT r::text FROM draft_issues r WHERE id=$1", ids[2]).Scan(&keptBefore); err != nil {
		t.Fatal(err)
	}
	holder := holding(t, roles.owner, "SELECT id FROM draft_issues WHERE id=$1 FOR UPDATE", ids[0])
	if code, body := call(t, contract, http.MethodDelete, base+"/api/v0/workspaces/deleted", actor, ""); code != http.StatusNoContent {
		t.Fatal(code, body)
	}
	job := parentDeletionJob(t, roles.owner, "workspace_drafts", workspace)
	deletionWorkerBlocked(t, roles.server, holder, job, "draft_issues")
	var live int
	if err := roles.owner.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM draft_issues WHERE id=ANY($1) AND deleted_at IS NULL", ids[:2]).Scan(&live); err != nil || live != 2 {
		t.Fatal("runtime window lost pending drafts", live, err)
	}
	requestRelease(t, holder)
	waitDeletionJob(t, roles.owner, job, "completed")
	for _, id := range ids[:2] {
		var stamped bool
		if err := roles.owner.QueryRow(pgtest.Soon(t), `SELECT d.deleted_at=w.deleted_at AND d.updated_at=w.deleted_at AND d.updated_by_id=$2 FROM draft_issues d JOIN workspaces w ON w.id=d.workspace_id WHERE d.id=$1`, id, actorID).Scan(&stamped); err != nil || !stamped {
			t.Errorf("draft %s not stamped by workspace request: %t, %v", id, stamped, err)
		}
	}
	var keptAfter string
	if err := roles.owner.QueryRow(pgtest.Soon(t), "SELECT r::text FROM draft_issues r WHERE id=$1", ids[2]).Scan(&keptAfter); err != nil || keptAfter != keptBefore {
		t.Errorf("other workspace draft changed: %s; want %s (%v)", keptAfter, keptBefore, err)
	}
}
