package migrations_test

import (
	"slices"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// callRow is the insertion of a call of the account actor by the credential
// of kind with the token, SQL literals (NULL for none); every other column a
// value its CHECKs take.
func callRow(id, actor, kind, token string) string {
	return "INSERT INTO api_activity_logs (id, actor_id, credential_kind, api_token_id, method, route, path, status, duration_ms, ip, " +
		"user_agent, request_id, created_at) VALUES (" + id + ", " + actor + ", " + kind + ", " + token + ", 'PATCH', '/api/v0/me', " +
		"'/api/v0/me', 200, 12, '127.0.0.1', 'Mozilla/5.0', 'req-1', now())"
}

// The api_activity_logs table (M8 design 3.8, 4.2, M8 P3a spec §2.4, R7):
// its columns, no workspace_id, no deleted_at and no default on any; its
// three indexes by name, the token's partial, and no foreign key, as a call
// outlives its token and an account is never removed. A row is a write of a
// session or a personal access token, exactly a pat's with its token; its
// route not empty, its path 1 to 2048 bytes, its status three digits from
// 100, its duration not negative, its user agent at most 512 characters, its
// request id at most 128. Each CHECK's counterexample breaks that CHECK
// alone: PostgreSQL tests a table's CHECKs in the order of their names and
// reports the first refusing one.
func TestAPIActivityLogsSchema(t *testing.T) {
	pool := newPool(t, pgtest.NewDatabase(t))
	if got, want := columnsOf(t, pool, "api_activity_logs"), []string{
		"id uuid NO -", "actor_id uuid NO -", "credential_kind text NO -", "api_token_id uuid YES -", "method text NO -", "route text NO -",
		"path text NO -", "status integer NO -", "duration_ms integer NO -", "ip inet YES -", "user_agent text NO -", "request_id text NO -",
		"created_at timestamp with time zone NO -",
	}; !slices.Equal(got, want) {
		t.Fatalf("api_activity_logs columns\n%q\nwant\n%q", got, want)
	}
	if got, want := indexesOf(t, pool, "api_activity_logs"), []string{
		"CREATE INDEX api_activity_logs_actor_id_api_token_id_created_at_idx ON public.api_activity_logs USING btree " +
			"(actor_id, api_token_id, created_at DESC, id DESC) WHERE (api_token_id IS NOT NULL)",
		"CREATE INDEX api_activity_logs_actor_id_created_at_idx ON public.api_activity_logs USING btree (actor_id, created_at DESC, id DESC)",
		"CREATE INDEX api_activity_logs_created_at_idx ON public.api_activity_logs USING btree (created_at)",
		"CREATE UNIQUE INDEX api_activity_logs_pkey ON public.api_activity_logs USING btree (id)",
	}; !slices.Equal(got, want) {
		t.Errorf("api_activity_logs indexes\n%q\nwant\n%q", got, want)
	}
	if got := foreignKeysOf(t, pool, "api_activity_logs"); len(got) != 0 {
		t.Errorf("api_activity_logs foreign keys = %q, want none", got)
	}

	// No user is there: no foreign key reads users.
	const session, pat = "'0199a2b4-0000-7000-8000-000000000301'", "'0199a2b4-0000-7000-8000-000000000302'"
	accepted(t, pool, callRow(session, "gen_random_uuid()", "'session'", "NULL"),
		callRow(pat, "gen_random_uuid()", "'pat'", "gen_random_uuid()"))
	set := func(assignments string) string {
		return "UPDATE api_activity_logs SET " + assignments + " WHERE id = " + session
	}
	refusedBy(t, pool, set("credential_kind = 'x'"), "23514", "api_activity_logs_credential_kind_check")
	// A pat's call has its token, a session's none.
	refusedBy(t, pool, set("credential_kind = 'pat'"), "23514", "api_activity_logs_api_token_id_check")
	refusedBy(t, pool, set("api_token_id = gen_random_uuid()"), "23514", "api_activity_logs_api_token_id_check")
	refusedBy(t, pool, "UPDATE api_activity_logs SET api_token_id = NULL WHERE id = "+pat, "23514", "api_activity_logs_api_token_id_check")
	// The four methods of a write; PUT, which no operation has today, for
	// later ones.
	for _, method := range []string{"'POST'", "'PUT'", "'DELETE'", "'PATCH'"} {
		accepted(t, pool, set("method = "+method))
	}
	for _, method := range []string{"'GET'", "'HEAD'", "'patch'"} {
		refusedBy(t, pool, set("method = "+method), "23514", "api_activity_logs_method_check")
	}
	refusedBy(t, pool, set("route = ''"), "23514", "api_activity_logs_route_check")
	accepted(t, pool, set("path = '/' || repeat('x', 2047)"))
	for _, path := range []string{"''", "'/' || repeat('x', 2048)", "'/' || repeat('é', 1024)"} {
		refusedBy(t, pool, set("path = "+path), "23514", "api_activity_logs_path_check")
	}
	accepted(t, pool, set("status = 100"), set("status = 999"), set("status = 499"))
	for _, status := range []string{"99", "1000"} {
		refusedBy(t, pool, set("status = "+status), "23514", "api_activity_logs_status_check")
	}
	accepted(t, pool, set("duration_ms = 0"))
	refusedBy(t, pool, set("duration_ms = -1"), "23514", "api_activity_logs_duration_ms_check")
	// At most 512 characters, however many bytes they take.
	accepted(t, pool, set("user_agent = repeat('界', 512)"), set("user_agent = ''"))
	refusedBy(t, pool, set("user_agent = repeat('x', 513)"), "23514", "api_activity_logs_user_agent_check")
	accepted(t, pool, set("request_id = repeat('x', 128)"))
	refusedBy(t, pool, set("request_id = repeat('x', 129)"), "23514", "api_activity_logs_request_id_check")
	accepted(t, pool, set("ip = NULL"), set("ip = '2001:db8::1'"))
	for _, column := range []string{"actor_id", "credential_kind", "method", "route", "path", "status", "duration_ms", "user_agent", "request_id",
		"created_at"} {
		nullRefused(t, pool, set(column+" = NULL"), column)
	}
}

// auditNames are the audit module's constraint and index names with what
// each is (TestConstraintAndIndexNames).
var auditNames = []string{
	"api_activity_logs_actor_id_api_token_id_created_at_idx iw",
	"api_activity_logs_actor_id_created_at_idx i",
	"api_activity_logs_api_token_id_check c",
	"api_activity_logs_created_at_idx i",
	"api_activity_logs_credential_kind_check c",
	"api_activity_logs_duration_ms_check c",
	"api_activity_logs_method_check c",
	"api_activity_logs_path_check c",
	"api_activity_logs_pkey iu",
	"api_activity_logs_pkey p",
	"api_activity_logs_request_id_check c",
	"api_activity_logs_route_check c",
	"api_activity_logs_status_check c",
	"api_activity_logs_user_agent_check c",
}
