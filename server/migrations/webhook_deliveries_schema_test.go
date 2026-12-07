package migrations_test

import (
	"context"
	"io/fs"
	"slices"
	"testing"
	"testing/fstest"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// deliveryRow is the insertion of a pending delivery of the webhook hook, an
// SQL literal: a test delivery when ping is true, else an event's about the
// resource of kind and id, SQL expressions (NULL for none); every other
// column a value its CHECKs take, attempts and errors their defaults.
func deliveryRow(hook, ping, kind, id string) string {
	return "INSERT INTO webhook_deliveries (id, webhook_id, event_id, event_type, occurred_at, actor_id, resource_kind, resource_id, changes, " +
		"ping, next_attempt_at) VALUES (gen_random_uuid(), " + hook + ", gen_random_uuid(), 'issue.updated', now(), NULL, " + kind + ", " + id +
		", '[]', " + ping + ", now())"
}

// The webhook_deliveries table (M8 design 4.2, M8 P2d spec §2.4, R2, R10,
// R12): its columns, no workspace_id, no deleted_at and no audit columns,
// attempts and errors 0 by default and no other default; the head's index,
// led by webhook_id so it is the cascading key's unconditional index too,
// and the partial unique key of a webhook's test delivery, by name; its one
// foreign key. A test delivery has no resource, an event's has one of the
// five kinds and its id; no negative count of attempts or of errors. Each
// CHECK's counterexample breaks that CHECK alone: PostgreSQL tests a table's
// CHECKs in the order of their names and reports the first refusing one. A
// webhook has one pending test delivery at most, beside any number of
// events'; another webhook has its own. And where the rows go: with their
// webhook, whatever deletes it.
func TestWebhookDeliveriesSchema(t *testing.T) {
	pool := newPool(t, pgtest.NewDatabase(t))
	if got, want := columnsOf(t, pool, "webhook_deliveries"), []string{
		"id uuid NO -", "webhook_id uuid NO -", "event_id uuid NO -", "event_type text NO -", "occurred_at timestamp with time zone NO -",
		"actor_id uuid YES -", "resource_kind text YES -", "resource_id uuid YES -", "changes jsonb NO -", "ping boolean NO -",
		"attempts integer NO 0", "errors smallint NO 0", "next_attempt_at timestamp with time zone NO -",
	}; !slices.Equal(got, want) {
		t.Fatalf("webhook_deliveries columns\n%q\nwant\n%q", got, want)
	}
	if got, want := indexesOf(t, pool, "webhook_deliveries"), []string{
		"CREATE UNIQUE INDEX webhook_deliveries_pkey ON public.webhook_deliveries USING btree (id)",
		"CREATE UNIQUE INDEX webhook_deliveries_webhook_id_ping_key ON public.webhook_deliveries USING btree (webhook_id) WHERE ping",
		"CREATE INDEX webhook_deliveries_webhook_id_ping_next_attempt_at_id_idx ON public.webhook_deliveries USING btree " +
			"(webhook_id, ping DESC, next_attempt_at, id)",
	}; !slices.Equal(got, want) {
		t.Errorf("webhook_deliveries indexes\n%q\nwant\n%q", got, want)
	}
	if got, want := foreignKeysOf(t, pool, "webhook_deliveries"), []string{
		"webhook_deliveries_webhook_id_fkey webhooks c",
	}; !slices.Equal(got, want) {
		t.Errorf("webhook_deliveries foreign keys\n%q\nwant\n%q", got, want)
	}

	daveHook, betaHook := "'0199a2b4-0000-7000-8000-000000000207'", "'0199a2b4-0000-7000-8000-000000000208'"
	accepted(t, pool,
		"INSERT INTO users (id, email, password, display_name) VALUES ("+hookOwner+", 'carol@corp.com', 'x', 'carol'), ("+
			hookOther+", 'dave@corp.com', 'x', 'dave'), ("+hookWriter+", 'erin@corp.com', 'x', 'erin')",
		"INSERT INTO workspaces (id, name, slug) VALUES ("+hookAcme+", 'Acme', 'acme'), ("+hookBeta+", 'Beta', 'beta')",
		hookRow(acmeHook, hookAcme, hookOwner, "'https://hooks.example/acme'", leastSealed, keyID),
		hookRow(daveHook, hookAcme, hookOther, "'https://hooks.example/dave'", leastSealed, keyID),
		hookRow(betaHook, hookBeta, hookOwner, "'https://hooks.example/beta'", leastSealed, keyID),
		deliveryRow(acmeHook, "false", "'issue'", "gen_random_uuid()"))
	if got := names(t, pool, "SELECT concat_ws(' ', attempts, errors) FROM webhook_deliveries"); !slices.Equal(got, []string{"0 0"}) {
		t.Errorf("a new delivery's attempts and errors = %q, want 0 0", got)
	}

	// An event's delivery is about a resource of one of the five kinds,
	// with its id; a test delivery is about none.
	for _, kind := range []string{"'project'", "'issue'", "'cycle'", "'module'", "'issue_comment'"} {
		accepted(t, pool, deliveryRow(acmeHook, "false", kind, "gen_random_uuid()"))
	}
	for _, c := range [][3]string{
		{"true", "'issue'", "gen_random_uuid()"}, {"true", "'issue'", "NULL"}, {"true", "NULL", "gen_random_uuid()"},
		{"false", "NULL", "NULL"}, {"false", "NULL", "gen_random_uuid()"}, {"false", "'issue'", "NULL"},
		{"false", "'workspace'", "gen_random_uuid()"}, {"false", "'Issue'", "gen_random_uuid()"}, {"false", "''", "gen_random_uuid()"},
	} {
		refusedBy(t, pool, deliveryRow(acmeHook, c[0], c[1], c[2]), "23514", "webhook_deliveries_resource_check")
	}
	first := "(SELECT id FROM webhook_deliveries ORDER BY id LIMIT 1)"
	set := func(assignments string) string {
		return "UPDATE webhook_deliveries SET " + assignments + " WHERE id=" + first
	}
	refusedBy(t, pool, set("attempts=-1"), "23514", "webhook_deliveries_attempts_check")
	refusedBy(t, pool, set("errors=-1"), "23514", "webhook_deliveries_errors_check")
	accepted(t, pool, set("attempts=6, errors=10"), set("attempts=0, errors=0"))
	for _, column := range []string{"webhook_id", "event_id", "event_type", "occurred_at", "changes", "ping", "attempts", "errors", "next_attempt_at"} {
		nullRefused(t, pool, set(column+"=NULL"), column)
	}

	// A webhook has one pending test delivery at most, beside its events'
	// (R10); another webhook has its own; once it is gone there may be
	// another.
	ping := deliveryRow(acmeHook, "true", "NULL", "NULL")
	accepted(t, pool, ping, deliveryRow(daveHook, "true", "NULL", "NULL"))
	refusedBy(t, pool, ping, "23505", "webhook_deliveries_webhook_id_ping_key")
	accepted(t, pool, "DELETE FROM webhook_deliveries WHERE ping AND webhook_id="+acmeHook, ping)

	// Where the rows go: with their webhook, whether its purge deletes it
	// or its workspace's or its owner's does.
	accepted(t, pool, deliveryRow(daveHook, "false", "'issue'", "gen_random_uuid()"), deliveryRow(betaHook, "false", "'cycle'", "gen_random_uuid()"))
	left := func(stmt string, want ...string) {
		t.Helper()
		accepted(t, pool, stmt)
		if got := names(t, pool, `SELECT concat_ws(' ', h.url, count(*)) COLLATE "C"
			FROM webhook_deliveries AS d JOIN webhooks AS h ON h.id = d.webhook_id GROUP BY h.url ORDER BY 1`); !slices.Equal(got, want) {
			t.Fatalf("after %s, the deliveries = %q, want %q", stmt, got, want)
		}
	}
	left("DELETE FROM users WHERE id="+hookWriter, "https://hooks.example/acme 7", "https://hooks.example/beta 1", "https://hooks.example/dave 2")
	left("DELETE FROM webhooks WHERE id="+acmeHook, "https://hooks.example/beta 1", "https://hooks.example/dave 2")
	left("DELETE FROM workspaces WHERE id="+hookBeta, "https://hooks.example/dave 2")
	left("DELETE FROM users WHERE id=" + hookOther)
}

// webhookDeliveryNames are the webhook module's webhook_deliveries
// constraint and index names with what each is
// (TestConstraintAndIndexNames).
var webhookDeliveryNames = []string{
	"webhook_deliveries_attempts_check c",
	"webhook_deliveries_errors_check c",
	"webhook_deliveries_pkey iu",
	"webhook_deliveries_pkey p",
	"webhook_deliveries_resource_check c",
	"webhook_deliveries_webhook_id_fkey f c",
	"webhook_deliveries_webhook_id_ping_key iuw",
	"webhook_deliveries_webhook_id_ping_next_attempt_at_id_idx i",
}

// 00058 on a database with webhooks (M8 P2d spec §2.4): Up adds the table
// and the chain's three columns, empty; Down drops them and first gives a
// webhook off for its backlog the reason failures, so that the CHECK of
// the three reasons it restores holds for every row, the webhook staying
// off; Up works once more.
func TestWebhookDeliveriesMigration(t *testing.T) {
	ctx := context.Background()
	pool := newPool(t, pgtest.NewEmptyDatabase(t))
	before, through := fstest.MapFS{}, fstest.MapFS{}
	entries, err := fs.ReadDir(migrations.FS(), ".")
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range entries {
		data, err := fs.ReadFile(migrations.FS(), e.Name())
		if err != nil {
			t.Fatal(err)
		}
		if e.Name() <= "00058_z" {
			through[e.Name()] = &fstest.MapFile{Data: data}
		}
		if e.Name() <= "00057_z" {
			before[e.Name()] = &fstest.MapFile{Data: data}
		}
	}
	migrate := func(fsys fs.FS, step func(*postgres.Migrator)) {
		m, err := postgres.NewMigrator(pool, fsys)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = m.Close() }()
		step(m)
	}
	migrate(before, func(m *postgres.Migrator) {
		if up, err := m.Up(ctx); err != nil || len(up) != 57 {
			t.Fatalf("Up through 00057 = %d migrations, %v; want 57", len(up), err)
		}
	})
	accepted(t, pool, "INSERT INTO users (id, email, password, display_name) VALUES ("+hookOwner+", 'carol@corp.com', 'x', 'carol'), ("+
		hookWriter+", 'erin@corp.com', 'x', 'erin')",
		"INSERT INTO workspaces (id, name, slug) VALUES ("+hookAcme+", 'Acme', 'acme')",
		hookRow(acmeHook, hookAcme, hookOwner, "'https://hooks.example/behind'", leastSealed, keyID),
		hookRow("gen_random_uuid()", hookAcme, hookOwner, "'https://hooks.example/healthy'", leastSealed, keyID))
	chains := "SELECT concat_ws(' ', url, coalesce(chain_id::text, '-'), coalesce(chain_beat_at::text, '-'), coalesce(wake_at::text, '-')) " +
		"FROM webhooks ORDER BY url"
	reasons := "SELECT concat_ws(' ', url, is_active, coalesce(disabled_reason, '-')) FROM webhooks ORDER BY url"
	gone := "SELECT concat_ws(' ', to_regclass('webhook_deliveries') IS NULL, count(*)) FROM information_schema.columns " +
		"WHERE table_schema = 'public' AND table_name = 'webhooks' AND column_name IN ('chain_id', 'chain_beat_at', 'wake_at')"
	migrate(through, func(m *postgres.Migrator) {
		for pass := range 2 {
			if up, err := m.Up(ctx); err != nil || len(up) != 1 || up[0].Version != 58 {
				t.Fatalf("Up %d = %v, %v; want only 58", pass, up, err)
			}
			if got, want := names(t, pool, chains), []string{"https://hooks.example/behind - - -", "https://hooks.example/healthy - - -"}; !slices.Equal(got, want) {
				t.Errorf("after Up %d the webhooks' chains = %q, want %q", pass, got, want)
			}
			accepted(t, pool, "UPDATE webhooks SET is_active = false, disabled_reason = 'backlog', chain_id = gen_random_uuid(), chain_beat_at = now() "+
				"WHERE id = "+acmeHook, deliveryRow(acmeHook, "false", "'issue'", "gen_random_uuid()"))
			if down, err := m.Down(ctx); err != nil || down == nil || down.Version != 58 {
				t.Fatalf("Down %d = %v, %v; want 58", pass, down, err)
			}
			if got, want := names(t, pool, reasons), []string{"https://hooks.example/behind f failures", "https://hooks.example/healthy t -"}; !slices.Equal(got, want) {
				t.Errorf("after Down %d the webhooks = %q, want %q", pass, got, want)
			}
			if got := names(t, pool, gone); !slices.Equal(got, []string{"t 0"}) {
				t.Errorf("after Down %d the table gone and the chain's columns left = %q, want t 0", pass, got)
			}
			refusedBy(t, pool, "UPDATE webhooks SET disabled_reason = 'backlog' WHERE id = "+acmeHook, "23514", "webhooks_disabled_reason_check")
		}
	})
}
