package migrations_test

import (
	"context"
	"io/fs"
	"math/rand/v2"
	"slices"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// The ids the webhooks table's tests write, as SQL literals: the owner of
// the webhooks, another admin who owns one, the account that last wrote
// them, two workspaces, and a webhook of acme.
const (
	hookOwner  = "'0199a2b4-0000-7000-8000-000000000201'"
	hookOther  = "'0199a2b4-0000-7000-8000-000000000202'"
	hookWriter = "'0199a2b4-0000-7000-8000-000000000203'"
	hookAcme   = "'0199a2b4-0000-7000-8000-000000000204'"
	hookBeta   = "'0199a2b4-0000-7000-8000-000000000205'"
	acmeHook   = "'0199a2b4-0000-7000-8000-000000000206'"
)

// hexBytes is n bytes of b as an SQL bytea expression.
func hexBytes(b string, n int) string {
	return "decode('" + strings.Repeat(b, n) + "', 'hex')"
}

// A sealed secret of the least length, a version byte, a 12-byte nonce and
// a 16-byte tag (M8 P2b spec §2.5), and a key id, 16 bytes.
var (
	leastSealed = hexBytes("01", 29)
	keyID       = hexBytes("ab", 16)
)

// hookRow is the insertion of the undeleted webhook id of workspace to url,
// an SQL literal, owned by owner and written by the writer, its secret
// sealed as sealed under the key id keyID, SQL expressions; every other
// column its default.
func hookRow(id, workspace, owner, url, sealed, keyID string) string {
	return "INSERT INTO webhooks (id, workspace_id, url, secret_ciphertext, secret_key_id, owner_id, created_by_id, updated_by_id, created_at, " +
		"updated_at) VALUES (" + id + ", " + workspace + ", " + url + ", " + sealed + ", " + keyID + ", " + owner + ", " + hookWriter + ", " +
		hookWriter + ", now(), now())"
}

// highEntropyURL is an http URL of exactly n bytes, its path drawn from
// RFC 3986's unreserved characters by a seeded generator: no compression
// would shrink it, so it fits an index as long as its bytes do.
func highEntropyURL(n int) string {
	const unreserved = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"
	r := rand.New(rand.NewPCG(55, 1024))
	url := []byte("https://hooks.example/")
	for len(url) < n {
		url = append(url, unreserved[r.IntN(len(unreserved))])
	}
	return string(url)
}

// The webhooks table (M8 design 4.2, M8 P2b spec §2.7): its columns, the
// five kinds of events off, the webhook on with no failure by default and
// no default on the instants; its indexes and foreign keys by name. The
// URL is http or https and ASCII only, as NormalizeURL stores it (R4), so
// the longest, 1024 bytes of it, fits the unique index however random, and
// a longer one is refused; a sealed secret is at least a version, a nonce
// and a tag long and its key id 16 bytes; the four reasons and none, backlog
// the fourth (00058); a reason only on a webhook that is off; no negative
// count of failures, and failures in a row exactly when they have the moment
// of the first (00057, M8 P2d spec §2.3); a chain's token exactly with its
// beat, and a wake-up time only with no chain (00058, M8 P2d spec §2.4).
// Among the undeleted rows a workspace has a URL once; once the webhook is
// soft deleted the URL is free again; another workspace has its own. Each
// CHECK's counterexample breaks that CHECK alone: PostgreSQL tests a
// table's CHECKs in the order of their names and reports the first
// refusing one. And where the rows go: the writer's purge keeps them
// without him, the workspace's and the owner's take their own.
func TestWebhooksSchema(t *testing.T) {
	pool := newPool(t, pgtest.NewDatabase(t))
	if got, want := columnsOf(t, pool, "webhooks"), []string{
		"id uuid NO -", "workspace_id uuid NO -", "url character varying NO -", "secret_ciphertext bytea NO -", "secret_key_id bytea NO -",
		"owner_id uuid NO -", "project boolean NO false", "issue boolean NO false", "cycle boolean NO false", "module boolean NO false",
		"issue_comment boolean NO false", "is_active boolean NO true", "disabled_reason text YES -", "consecutive_failures integer NO 0",
		"created_by_id uuid YES -", "updated_by_id uuid YES -", "created_at timestamp with time zone NO -",
		"updated_at timestamp with time zone NO -", "deleted_at timestamp with time zone YES -", "failing_since timestamp with time zone YES -",
		"chain_id uuid YES -", "chain_beat_at timestamp with time zone YES -", "wake_at timestamp with time zone YES -",
	}; !slices.Equal(got, want) {
		t.Fatalf("webhooks columns\n%q\nwant\n%q", got, want)
	}
	if got, want := indexesOf(t, pool, "webhooks"), []string{
		"CREATE INDEX webhooks_chain_id_idx ON public.webhooks USING btree (chain_id) WHERE (chain_id IS NOT NULL)",
		"CREATE INDEX webhooks_deleted_at_idx ON public.webhooks USING btree (deleted_at) WHERE (deleted_at IS NOT NULL)",
		"CREATE INDEX webhooks_owner_id_idx ON public.webhooks USING btree (owner_id)",
		"CREATE UNIQUE INDEX webhooks_pkey ON public.webhooks USING btree (id)",
		"CREATE INDEX webhooks_wake_at_idx ON public.webhooks USING btree (wake_at) WHERE (wake_at IS NOT NULL)",
		"CREATE INDEX webhooks_workspace_id_active_idx ON public.webhooks USING btree (workspace_id) WHERE (is_active AND (deleted_at IS NULL))",
		"CREATE INDEX webhooks_workspace_id_idx ON public.webhooks USING btree (workspace_id)",
		"CREATE UNIQUE INDEX webhooks_workspace_id_url_key ON public.webhooks USING btree (workspace_id, url) WHERE (deleted_at IS NULL)",
	}; !slices.Equal(got, want) {
		t.Errorf("webhooks indexes\n%q\nwant\n%q", got, want)
	}
	if got, want := foreignKeysOf(t, pool, "webhooks"), []string{
		"webhooks_created_by_id_fkey users n", "webhooks_owner_id_fkey users c", "webhooks_updated_by_id_fkey users n",
		"webhooks_workspace_id_fkey workspaces c",
	}; !slices.Equal(got, want) {
		t.Errorf("webhooks foreign keys\n%q\nwant\n%q", got, want)
	}

	accepted(t, pool,
		"INSERT INTO users (id, email, password, display_name) VALUES ("+hookOwner+", 'carol@corp.com', 'x', 'carol'), ("+
			hookOther+", 'dave@corp.com', 'x', 'dave'), ("+hookWriter+", 'erin@corp.com', 'x', 'erin')",
		"INSERT INTO workspaces (id, name, slug) VALUES ("+hookAcme+", 'Acme', 'acme'), ("+hookBeta+", 'Beta', 'beta')",
		hookRow(acmeHook, hookAcme, hookOwner, "'https://hooks.example/acme'", leastSealed, keyID))
	if got, want := names(t, pool, "SELECT concat_ws(' ', project, issue, cycle, module, issue_comment, is_active, coalesce(disabled_reason, '-'), "+
		"consecutive_failures, coalesce(failing_since::text, '-')) FROM webhooks WHERE id="+acmeHook), []string{"f f f f f t - 0 -"}; !slices.Equal(got, want) {
		t.Errorf("a new webhook's kinds, state and failures = %q, want %q", got, want)
	}

	set := func(assignments string) string { return "UPDATE webhooks SET " + assignments + " WHERE id=" + acmeHook }
	// The URL, as NormalizeURL stores it (spec §2.6, R4): http or https in
	// lower case, and ASCII only, whatever the bytes a character takes.
	for _, url := range []string{"'ftp://hooks.example/'", "'HTTPS://hooks.example/'", "'hooks.example/'", "''", "'https://hooks.exämple/'",
		"'https://hooks.example/caf" + "é'", "'https://hooks.example/' || repeat('界', 1000)"} {
		refusedBy(t, pool, hookRow("gen_random_uuid()", hookBeta, hookOwner, url, leastSealed, keyID), "23514", "webhooks_url_check")
	}
	// The longest URL, 1024 bytes of high entropy, fits the unique index;
	// one byte more is refused by its type.
	longest := highEntropyURL(1024)
	accepted(t, pool, hookRow("gen_random_uuid()", hookAcme, hookOwner, "'"+longest+"'", leastSealed, keyID))
	if got := names(t, pool, "SELECT octet_length(url)::text FROM webhooks WHERE url = '"+longest+"'"); !slices.Equal(got, []string{"1024"}) {
		t.Errorf("the longest URL's bytes = %q, want 1024", got)
	}
	refusedBy(t, pool, hookRow("gen_random_uuid()", hookAcme, hookOwner, "'"+longest+"x'", leastSealed, keyID), "22001", "")
	// A sealed secret holds a version byte, a nonce and a tag at least; a
	// webhook's own seals to 80 bytes (spec §2.5). A key id is 16 bytes.
	for _, sealed := range []string{"''::bytea", hexBytes("01", 1), hexBytes("01", 28)} {
		refusedBy(t, pool, set("secret_ciphertext="+sealed), "23514", "webhooks_secret_ciphertext_check")
	}
	accepted(t, pool, set("secret_ciphertext="+hexBytes("01", 80)), set("secret_ciphertext="+leastSealed))
	for _, id := range []string{"''::bytea", hexBytes("ab", 15), hexBytes("ab", 17)} {
		refusedBy(t, pool, set("secret_key_id="+id), "23514", "webhooks_secret_key_id_check")
	}
	// The four reasons and none, on a webhook that is off, backlog the
	// fourth (M8 P2d spec §2.4, R9); a reason only on one that is off, so
	// turning one on clears it.
	for _, reason := range []string{"'paused'", "'Failures'", "'Backlog'", "''"} {
		refusedBy(t, pool, set("is_active=false, disabled_reason="+reason), "23514", "webhooks_disabled_reason_check")
	}
	accepted(t, pool, set("is_active=false, disabled_reason='owner_not_admin'"), set("disabled_reason='secret_unavailable'"),
		set("disabled_reason=NULL"), set("disabled_reason='backlog'"), set("disabled_reason='failures'"))
	for _, stmt := range []string{
		set("is_active=true"),
		"INSERT INTO webhooks (id, workspace_id, url, secret_ciphertext, secret_key_id, owner_id, disabled_reason, created_at, updated_at) " +
			"VALUES (gen_random_uuid(), " + hookBeta + ", 'https://hooks.example/on', " + leastSealed + ", " + keyID + ", " + hookOwner + ", 'failures', now(), now())",
	} {
		refusedBy(t, pool, stmt, "23514", "webhooks_active_reason_check")
	}
	accepted(t, pool, set("is_active=true, disabled_reason=NULL"))
	refusedBy(t, pool, set("consecutive_failures=-1"), "23514", "webhooks_consecutive_failures_check")
	// Failures in a row without the moment of the first, and the moment
	// without failures, are refused (M8 P2d spec §2.3).
	refusedBy(t, pool, set("consecutive_failures=1"), "23514", "webhooks_failing_since_check")
	refusedBy(t, pool, set("failing_since=now()"), "23514", "webhooks_failing_since_check")
	accepted(t, pool, set("consecutive_failures=2147483647, failing_since=now()"), set("consecutive_failures=0, failing_since=NULL"))
	// A chain's token comes and goes with its beat; a webhook waits to be
	// woken only with no chain (M8 P2d spec §2.4, R2, R12).
	refusedBy(t, pool, set("chain_id=gen_random_uuid()"), "23514", "webhooks_chain_check")
	refusedBy(t, pool, set("chain_beat_at=now()"), "23514", "webhooks_chain_check")
	accepted(t, pool, set("wake_at=now()"), set("chain_id=gen_random_uuid(), chain_beat_at=now(), wake_at=NULL"))
	refusedBy(t, pool, set("wake_at=now()"), "23514", "webhooks_wake_at_check")
	accepted(t, pool, set("chain_id=NULL, chain_beat_at=NULL, wake_at=now()"), set("wake_at=NULL"))
	for _, column := range []string{"workspace_id", "url", "secret_ciphertext", "secret_key_id", "owner_id", "project", "issue", "cycle", "module",
		"issue_comment", "is_active", "consecutive_failures", "created_at", "updated_at"} {
		nullRefused(t, pool, set(column+"=NULL"), column)
	}
	nullRefused(t, pool, "INSERT INTO webhooks (id, workspace_id, url, secret_ciphertext, secret_key_id, owner_id) VALUES (gen_random_uuid(), "+
		hookAcme+", 'https://hooks.example/fresh', "+leastSealed+", "+keyID+", "+hookOwner+")", "created_at")

	// A workspace has a URL once among its undeleted webhooks, whoever owns
	// them; the URL is compared as stored, so another path's case is
	// another URL. Another workspace has its own; once the webhook is soft
	// deleted its URL is free again, beside the deleted row.
	again := hookRow("gen_random_uuid()", hookAcme, hookOther, "'https://hooks.example/acme'", leastSealed, keyID)
	refusedBy(t, pool, again, "23505", "webhooks_workspace_id_url_key")
	accepted(t, pool, hookRow("gen_random_uuid()", hookBeta, hookOwner, "'https://hooks.example/acme'", leastSealed, keyID),
		hookRow("gen_random_uuid()", hookAcme, hookOwner, "'https://hooks.example/ACME'", leastSealed, keyID),
		set("deleted_at=now()"), again)
	refusedBy(t, pool, again, "23505", "webhooks_workspace_id_url_key")

	// Where the rows go: the writer's purge keeps every webhook without
	// him; a workspace's takes its own, and an owner's his.
	accepted(t, pool, "DELETE FROM webhooks",
		hookRow(acmeHook, hookAcme, hookOwner, "'https://hooks.example/acme'", leastSealed, keyID),
		hookRow("gen_random_uuid()", hookAcme, hookOther, "'https://hooks.example/dave'", leastSealed, keyID),
		hookRow("gen_random_uuid()", hookBeta, hookOwner, "'https://hooks.example/beta'", leastSealed, keyID))
	left := func(stmt string, want ...string) {
		t.Helper()
		accepted(t, pool, stmt)
		if got := names(t, pool, `SELECT concat_ws(' ', u.display_name, w.slug, h.url,
				CASE WHEN h.created_by_id IS NULL AND h.updated_by_id IS NULL THEN 'unwritten' END) COLLATE "C"
			FROM webhooks AS h JOIN users AS u ON u.id = h.owner_id JOIN workspaces AS w ON w.id = h.workspace_id ORDER BY 1`); !slices.Equal(got, want) {
			t.Fatalf("after %s, the webhooks = %q, want %q", stmt, got, want)
		}
	}
	left("DELETE FROM users WHERE id="+hookWriter, "carol acme https://hooks.example/acme unwritten", "carol beta https://hooks.example/beta unwritten",
		"dave acme https://hooks.example/dave unwritten")
	left("DELETE FROM workspaces WHERE id="+hookBeta, "carol acme https://hooks.example/acme unwritten", "dave acme https://hooks.example/dave unwritten")
	left("DELETE FROM users WHERE id="+hookOwner, "dave acme https://hooks.example/dave unwritten")
}

// webhookNames are the webhook module's constraint and index names with
// what each is (TestConstraintAndIndexNames).
var webhookNames = []string{
	"webhooks_active_reason_check c",
	"webhooks_chain_check c",
	"webhooks_chain_id_idx iw",
	"webhooks_consecutive_failures_check c",
	"webhooks_created_by_id_fkey f n",
	"webhooks_deleted_at_idx iw",
	"webhooks_disabled_reason_check c",
	"webhooks_failing_since_check c",
	"webhooks_owner_id_fkey f c",
	"webhooks_owner_id_idx i",
	"webhooks_pkey iu",
	"webhooks_pkey p",
	"webhooks_secret_ciphertext_check c",
	"webhooks_secret_key_id_check c",
	"webhooks_updated_by_id_fkey f n",
	"webhooks_url_check c",
	"webhooks_wake_at_check c",
	"webhooks_wake_at_idx iw",
	"webhooks_workspace_id_active_idx iw",
	"webhooks_workspace_id_fkey f c",
	"webhooks_workspace_id_idx i",
	"webhooks_workspace_id_url_key iuw",
}

// 00057 on a database with webhooks (M8 P2d spec §2.3): Up gives one with
// failures in a row the moment it ran as the first's, and none to one
// without, before its CHECK; Down drops the column and the CHECK and keeps
// the failures; Up works once more.
func TestWebhooksFailingSinceMigration(t *testing.T) {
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
		if e.Name() <= "00057_z" {
			through[e.Name()] = &fstest.MapFile{Data: data}
		}
		if e.Name() <= "00056_z" {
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
		if up, err := m.Up(ctx); err != nil || len(up) != 56 {
			t.Fatalf("Up through 00056 = %d migrations, %v; want 56", len(up), err)
		}
	})
	accepted(t, pool, "INSERT INTO users (id, email, password, display_name) VALUES ("+hookOwner+", 'carol@corp.com', 'x', 'carol'), ("+
		hookWriter+", 'erin@corp.com', 'x', 'erin')",
		"INSERT INTO workspaces (id, name, slug) VALUES ("+hookAcme+", 'Acme', 'acme')",
		hookRow(acmeHook, hookAcme, hookOwner, "'https://hooks.example/failing'", leastSealed, keyID),
		hookRow("gen_random_uuid()", hookAcme, hookOwner, "'https://hooks.example/healthy'", leastSealed, keyID),
		"UPDATE webhooks SET consecutive_failures = 3 WHERE id = "+acmeHook)
	state := "SELECT concat_ws(' ', url, consecutive_failures, CASE WHEN failing_since IS NULL THEN 'none' WHEN failing_since <= now() " +
		"THEN 'since' END) FROM webhooks ORDER BY url"
	migrate(through, func(m *postgres.Migrator) {
		for pass := range 2 {
			if up, err := m.Up(ctx); err != nil || len(up) != 1 || up[0].Version != 57 {
				t.Fatalf("Up %d = %v, %v; want only 57", pass, up, err)
			}
			if got, want := names(t, pool, state), []string{"https://hooks.example/failing 3 since", "https://hooks.example/healthy 0 none"}; !slices.Equal(got, want) {
				t.Errorf("after Up %d the webhooks = %q, want %q", pass, got, want)
			}
			refusedBy(t, pool, "UPDATE webhooks SET failing_since = NULL WHERE id = "+acmeHook, "23514", "webhooks_failing_since_check")
			if down, err := m.Down(ctx); err != nil || down == nil || down.Version != 57 {
				t.Fatalf("Down %d = %v, %v; want 57", pass, down, err)
			}
			if got := names(t, pool, "SELECT concat_ws(' ', url, consecutive_failures) FROM webhooks ORDER BY url"); !slices.Equal(got,
				[]string{"https://hooks.example/failing 3", "https://hooks.example/healthy 0"}) {
				t.Errorf("after Down %d the webhooks = %q, want their failures kept", pass, got)
			}
		}
	})
}
