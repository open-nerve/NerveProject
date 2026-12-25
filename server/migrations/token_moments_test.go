package migrations_test

import (
	"context"
	"slices"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// 00064 on a database with tokens: each keeps when it expires and when it
// was last used, neither taken for the other, under the new names after Up
// and under the old ones after Down.
func TestTokenMomentsMigration(t *testing.T) {
	ctx := context.Background()
	pool := newPool(t, pgtest.NewEmptyDatabase(t))
	m, err := postgres.NewMigrator(pool, migrations.FS())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = m.Close() })
	up := func() {
		t.Helper()
		if _, err := m.Up(ctx); err != nil {
			t.Fatal(err)
		}
	}
	down := func() {
		t.Helper()
		for version := int64(0); version != 64; {
			down, err := m.Down(ctx)
			if err != nil || down == nil {
				t.Fatalf("Down = %v, %v; want 64 to go down", down, err)
			}
			version = down.Version
		}
	}
	up()
	down()
	accepted(t, pool,
		"INSERT INTO users (id, email, password, display_name) VALUES ("+issueBob+", 'bob@corp.com', 'x', 'bob')",
		"INSERT INTO api_tokens (id, user_id, token_hash, label, expired_at, last_used) VALUES "+
			"(gen_random_uuid(), "+issueBob+", sha256('a'), 'expires', '2027-01-02T03:04:05Z', NULL), "+
			"(gen_random_uuid(), "+issueBob+", sha256('b'), 'used', NULL, '2026-10-17T08:00:00Z')")
	want := []string{"expires 2027-01-02 03:04:05 -", "used - 2026-10-17 08:00:00"}
	check := func(after, expiry, use string) {
		t.Helper()
		moment := func(column string) string { return "coalesce((" + column + " AT TIME ZONE 'UTC')::text, '-')" }
		got := names(t, pool, "SELECT label || ' ' || "+moment(expiry)+" || ' ' || "+moment(use)+" FROM api_tokens ORDER BY label")
		if !slices.Equal(got, want) {
			t.Errorf("after %s the tokens are %q, want %q", after, got, want)
		}
	}
	check("storing them", "expired_at", "last_used")
	for range 2 {
		up()
		check("Up", "expires_at", "last_used_at")
		down()
		check("Down", "expired_at", "last_used")
	}
}
