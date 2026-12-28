package postgresadapter_test

import (
	"context"
	"fmt"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge/purgetest"
)

func purgeToken(t *testing.T, s *postgresadapter.Store, pool *pgxpool.Pool, user uuid.UUID, label string, id uuid.UUID, deleted *time.Time) uuid.UUID {
	t.Helper()
	n := newToken(user, label, now)
	n.ID = id
	mustCreateToken(t, s, n)
	if deleted != nil {
		exec(t, pool, "UPDATE api_tokens SET deleted_at=$2 WHERE id=$1", id, *deleted)
	}
	return id
}

// Compare complete persisted rows: housekeeping must not edit accounts,
// profiles, or sessions, including sessions already expired.
func accountRows(t *testing.T, pool *pgxpool.Pool) [3]string {
	t.Helper()
	var rows [3]string
	for i, query := range []string{
		"SELECT jsonb_agg(to_jsonb(u) ORDER BY id)::text FROM users u",
		"SELECT jsonb_agg(to_jsonb(p) ORDER BY id)::text FROM profiles p",
		"SELECT jsonb_agg(to_jsonb(s) ORDER BY id)::text FROM auth_sessions s",
	} {
		if err := pool.QueryRow(context.Background(), query).Scan(&rows[i]); err != nil {
			t.Fatal(err)
		}
	}
	return rows
}

// The purge of the tokens, the module's one table, leaves the accounts, their
// profiles and their sessions as they are, one that has expired too.
func TestPurgeAPITokens(t *testing.T) {
	s, pool := newStore(t)
	u := newUser("purge@corp.com")
	mustCreate(t, s, u)
	if err := s.CreateDefaultProfile(t.Context(), uuid.NewV7(), u.ID, now); err != nil {
		t.Fatal(err)
	}
	sessionUntil(t, s, u, now.Add(-24*time.Hour))
	before := accountRows(t, pool)
	purger := identity.Provide(pool).Purger
	purgetest.Table{Name: "api_tokens", Pool: pool, Tx: postgres.NewTxManager(pool, time.Second), Purger: purger, Now: now,
		Insert: func(n int, deleted *time.Time) {
			purgeToken(t, s, pool, u.ID, fmt.Sprintf("token %d", n), purgetest.ID(n), deleted)
		}}.Check(t)
	if after := accountRows(t, pool); after != before {
		t.Errorf("the accounts, profiles and sessions are %v after it, want %v", after, before)
	}
	if !slices.Equal(purger.Tables(), []string{"api_tokens"}) {
		t.Errorf("purges %q, want api_tokens alone", purger.Tables())
	}
}
