package migrations_test

import (
	"context"
	"slices"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// logRow is the insertion of a log row of the webhook hook rendered for
// owner, SQL literals, whose outcome is status, kind and body, SQL
// expressions (NULL for none), its request's body request; every other
// column a value its CHECKs take.
func logRow(hook, owner, status, kind, body, request string) string {
	return "INSERT INTO webhook_logs (id, webhook_id, owner_id, delivery_id, event_id, event_type, attempt, request_url, request_headers, " +
		"request_body, request_truncated, response_status, error_kind, response_body, duration_ms, created_at) VALUES (gen_random_uuid(), " +
		hook + ", " + owner + ", gen_random_uuid(), gen_random_uuid(), 'issue.updated', 1, 'https://hooks.example/acme', " +
		`'{"X-Nerve-Event":"issue.updated"}', ` + request + ", false, " + status + ", " + kind + ", " + body + ", 12, now())"
}

// The webhook_logs table (M8 design 3.7, 4.2, M8 P2c spec §2.7, R15): its
// columns, no workspace_id and no deleted_at, no default on any; its
// indexes and foreign keys by name. A row is a request sent: its attempt
// counted from 1; its request's body at most 64 KiB; the receiver's status
// as net/http hands it back, any three digits, 0 to 999, or why there was
// none, exactly one of the two; the response's body at most 4 KiB and only
// with a status, whatever it holds once the domain normalized it; a
// duration not negative. Each CHECK's counterexample breaks that CHECK
// alone: PostgreSQL tests a table's CHECKs in the order of their names and
// reports the first refusing one. And where the rows go: with their
// webhook's purge, and with the owner they were rendered for.
func TestWebhookLogsSchema(t *testing.T) {
	pool := newPool(t, pgtest.NewDatabase(t))
	if got, want := columnsOf(t, pool, "webhook_logs"), []string{
		"id uuid NO -", "webhook_id uuid NO -", "owner_id uuid NO -", "delivery_id uuid NO -", "event_id uuid NO -", "event_type text NO -",
		"attempt integer NO -", "request_url character varying NO -", "request_headers jsonb NO -", "request_body text NO -",
		"request_truncated boolean NO -", "response_status integer YES -", "error_kind text YES -", "response_body text YES -",
		"duration_ms integer NO -", "created_at timestamp with time zone NO -",
	}; !slices.Equal(got, want) {
		t.Fatalf("webhook_logs columns\n%q\nwant\n%q", got, want)
	}
	if got, want := indexesOf(t, pool, "webhook_logs"), []string{
		"CREATE INDEX webhook_logs_created_at_idx ON public.webhook_logs USING btree (created_at)",
		"CREATE INDEX webhook_logs_owner_id_idx ON public.webhook_logs USING btree (owner_id)",
		"CREATE UNIQUE INDEX webhook_logs_pkey ON public.webhook_logs USING btree (id)",
		"CREATE INDEX webhook_logs_webhook_id_owner_id_created_at_idx ON public.webhook_logs USING btree (webhook_id, owner_id, created_at DESC, id DESC)",
	}; !slices.Equal(got, want) {
		t.Errorf("webhook_logs indexes\n%q\nwant\n%q", got, want)
	}
	if got, want := foreignKeysOf(t, pool, "webhook_logs"), []string{
		"webhook_logs_owner_id_fkey users c", "webhook_logs_webhook_id_fkey webhooks c",
	}; !slices.Equal(got, want) {
		t.Errorf("webhook_logs foreign keys\n%q\nwant\n%q", got, want)
	}

	accepted(t, pool,
		"INSERT INTO users (id, email, password, display_name) VALUES ("+hookOwner+", 'carol@corp.com', 'x', 'carol'), ("+
			hookOther+", 'dave@corp.com', 'x', 'dave'), ("+hookWriter+", 'erin@corp.com', 'x', 'erin')",
		"INSERT INTO workspaces (id, name, slug) VALUES ("+hookAcme+", 'Acme', 'acme')",
		hookRow(acmeHook, hookAcme, hookOwner, "'https://hooks.example/acme'", leastSealed, keyID))
	row := func(status, kind, body, request string) string {
		return logRow(acmeHook, hookOwner, status, kind, body, request)
	}
	// Any status net/http hands back, three digits or fewer, with a body
	// of at most 4 KiB, whatever text the domain normalized it to; a body
	// with no status is refused, as are the statuses past three digits.
	for _, status := range []string{"0", "99", "100", "200", "599", "600", "999"} {
		for _, body := range []string{"NULL", "''"} {
			if _, err := pool.Exec(context.Background(), row(status, "NULL", body, "'{}'")); err != nil {
				t.Errorf("status %s, body %s: %v; want it taken", status, body, err)
			}
		}
	}
	accepted(t, pool, row("200", "NULL", "repeat('x', 4096)", "'{}'"), row("500", "NULL", "repeat('界', 1365)", "'{}'"),
		row("200", "NULL", "'"+strings.Repeat("�", 1365)+"'", "repeat('x', 65536)"))
	for _, status := range []string{"-1", "1000", "2147483647"} {
		refusedBy(t, pool, row(status, "NULL", "NULL", "'{}'"), "23514", "webhook_logs_response_status_check")
	}
	for _, body := range []string{"repeat('x', 4097)", "repeat('界', 1366)"} {
		refusedBy(t, pool, row("200", "NULL", body, "'{}'"), "23514", "webhook_logs_response_body_check")
	}
	refusedBy(t, pool, row("NULL", "'timeout'", "''", "'{}'"), "23514", "webhook_logs_response_body_check")
	// The three kinds of error, each with no status and no body; another
	// kind is refused.
	for _, kind := range []string{"'timeout'", "'unreachable'", "'blocked'"} {
		accepted(t, pool, row("NULL", kind, "NULL", "'{}'"))
	}
	for _, kind := range []string{"'Timeout'", "'refused'", "''"} {
		refusedBy(t, pool, row("NULL", kind, "NULL", "'{}'"), "23514", "webhook_logs_error_kind_check")
	}
	// Exactly one of a status and an error.
	for _, both := range []string{row("200", "'timeout'", "NULL", "'{}'"), row("NULL", "NULL", "NULL", "'{}'")} {
		refusedBy(t, pool, both, "23514", "webhook_logs_outcome_check")
	}
	// The request's body is at most 64 KiB, in bytes.
	for _, request := range []string{"repeat('x', 65537)", "repeat('界', 21846)"} {
		refusedBy(t, pool, row("200", "NULL", "NULL", request), "23514", "webhook_logs_request_body_check")
	}

	first := "(SELECT id FROM webhook_logs ORDER BY id LIMIT 1)"
	set := func(assignments string) string {
		return "UPDATE webhook_logs SET " + assignments + " WHERE id=" + first
	}
	for _, attempt := range []string{"0", "-1"} {
		refusedBy(t, pool, set("attempt="+attempt), "23514", "webhook_logs_attempt_check")
	}
	accepted(t, pool, set("attempt=6"), set("attempt=1"))
	refusedBy(t, pool, set("duration_ms=-1"), "23514", "webhook_logs_duration_ms_check")
	accepted(t, pool, set("duration_ms=0"))
	for _, column := range []string{"webhook_id", "owner_id", "delivery_id", "event_id", "event_type", "attempt", "request_url", "request_headers",
		"request_body", "request_truncated", "duration_ms", "created_at"} {
		nullRefused(t, pool, set(column+"=NULL"), column)
	}
	refusedBy(t, pool, set("request_url='https://hooks.example/'||repeat('x', 1003)"), "22001", "")

	// Where the rows go: the webhook's purge takes its logs, the owner's
	// those rendered for him.
	daveHook := "'0199a2b4-0000-7000-8000-000000000207'"
	accepted(t, pool, "DELETE FROM webhook_logs", hookRow(daveHook, hookAcme, hookOther, "'https://hooks.example/dave'", leastSealed, keyID))
	accepted(t, pool, logRow(acmeHook, hookOwner, "200", "NULL", "NULL", "'{}'"), logRow(acmeHook, hookOther, "200", "NULL", "NULL", "'{}'"),
		logRow(daveHook, hookOwner, "200", "NULL", "NULL", "'{}'"))
	left := func(stmt string, want ...string) {
		t.Helper()
		accepted(t, pool, stmt)
		if got := names(t, pool, `SELECT concat_ws(' ', h.url, u.display_name) COLLATE "C"
			FROM webhook_logs AS l JOIN webhooks AS h ON h.id = l.webhook_id JOIN users AS u ON u.id = l.owner_id ORDER BY 1`); !slices.Equal(got, want) {
			t.Fatalf("after %s, the logs = %q, want %q", stmt, got, want)
		}
	}
	left("DELETE FROM users WHERE id="+hookWriter, "https://hooks.example/acme carol", "https://hooks.example/acme dave",
		"https://hooks.example/dave carol")
	left("DELETE FROM webhooks WHERE id="+acmeHook, "https://hooks.example/dave carol")
	left("DELETE FROM users WHERE id=" + hookOwner)
}

// webhookLogNames are the webhook module's webhook_logs constraint and
// index names with what each is (TestConstraintAndIndexNames).
var webhookLogNames = []string{
	"webhook_logs_attempt_check c",
	"webhook_logs_created_at_idx i",
	"webhook_logs_duration_ms_check c",
	"webhook_logs_error_kind_check c",
	"webhook_logs_outcome_check c",
	"webhook_logs_owner_id_fkey f c",
	"webhook_logs_owner_id_idx i",
	"webhook_logs_pkey iu",
	"webhook_logs_pkey p",
	"webhook_logs_request_body_check c",
	"webhook_logs_response_body_check c",
	"webhook_logs_response_status_check c",
	"webhook_logs_webhook_id_fkey f c",
	"webhook_logs_webhook_id_owner_id_created_at_idx i",
}
