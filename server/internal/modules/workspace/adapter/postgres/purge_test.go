package postgresadapter_test

import (
	"context"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/workspace/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge/purgetest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// purgedTables are the module's tables in the order they are purged, children
// first.
var purgedTables = []string{"workspace_user_properties", "workspace_member_invites", "workspace_members", "workspaces"}

func TestModulePurge(t *testing.T) {
	for _, table := range purgedTables {
		t.Run(table, func(t *testing.T) {
			s, pool := newStore(t)
			parent := purgeParent(t, s, pool)
			purgetest.Table{Name: table, Pool: pool, Tx: postgres.NewTxManager(pool, time.Second), Purger: workspace.Provide(pool, nil).Purger, Now: now,
				Insert: func(n int, deleted *time.Time) { purgeRow(t, s, pool, table, purgetest.ID(n), parent, deleted) }}.Check(t)
		})
	}
	if tables := workspace.Provide(nil, nil).Purger.Tables(); !slices.Equal(tables, purgedTables) {
		t.Errorf("purges %q, want %q", tables, purgedTables)
	}
	t.Run("child before parent direct counts", func(t *testing.T) {
		s, pool := newStore(t)
		cutoff, old := now.Add(-60*24*time.Hour), now.Add(-61*24*time.Hour)
		parent := purgeParent(t, s, pool)
		root := purgetest.ID(90)
		purgeRow(t, s, pool, "workspaces", root, parent, &old)
		purgeRow(t, s, pool, "workspace_user_properties", purgetest.ID(91), root, &old)
		purgeRow(t, s, pool, "workspace_member_invites", purgetest.ID(92), root, &old)
		purgeRow(t, s, pool, "workspace_members", purgetest.ID(93), root, &old)
		count, err := purgetest.All(t.Context(), workspace.Provide(pool, nil).Purger, cutoff, 1)
		if err != nil || count != 4 {
			t.Fatalf("child-before-parent direct count=%d,%v; want 4 (no CASCADE stealing eligible rows)", count, err)
		}
	})
	t.Run("old parent cascades recent children", func(t *testing.T) {
		s, pool := newStore(t)
		cutoff, old, recent := now.Add(-60*24*time.Hour), now.Add(-61*24*time.Hour), now.Add(-59*24*time.Hour)
		parent := purgeParent(t, s, pool)
		root := purgetest.ID(90)
		purgeRow(t, s, pool, "workspaces", root, parent, &old)
		purgeRow(t, s, pool, "workspace_user_properties", purgetest.ID(91), root, &recent)
		purgeRow(t, s, pool, "workspace_member_invites", purgetest.ID(92), root, &recent)
		purgeRow(t, s, pool, "workspace_members", purgetest.ID(93), root, &recent)
		count, err := purgetest.All(t.Context(), workspace.Provide(pool, nil).Purger, cutoff, 1)
		if err != nil || count != 1 {
			t.Fatalf("recent CASCADE direct count=%d,%v; want parent only", count, err)
		}
		for _, table := range purgedTables {
			var exists bool
			if err := pool.QueryRow(context.Background(), "SELECT EXISTS(SELECT 1 FROM "+table+" WHERE id=ANY($1))", []uuid.UUID{purgetest.ID(90), purgetest.ID(91), purgetest.ID(92), purgetest.ID(93), purgetest.ID(94), purgetest.ID(95)}).Scan(&exists); err != nil || exists {
				t.Fatalf("%s cascade rows exist=%v err=%v", table, exists, err)
			}
		}
	})
}

func purgeParent(t *testing.T, s *postgresadapter.Store, pool *pgxpool.Pool) uuid.UUID {
	t.Helper()
	user := newAccount(t, pool, uuid.NewV7().String()+"@corp.com")
	return newWorkspace(t, s, "Parent", uuid.NewV7().String(), user).ID
}

func purgeRow(t *testing.T, s *postgresadapter.Store, pool *pgxpool.Pool, table string, id, parent uuid.UUID, deleted *time.Time) {
	t.Helper()
	ctx := context.Background()
	user := newAccount(t, pool, uuid.NewV7().String()+"@corp.com")
	var err error
	switch table {
	case "workspaces":
		_, err = s.CreateWorkspace(ctx, app.WorkspaceRow{ID: id, Name: "Purge", Slug: id.String(), Timezone: "UTC", CreatedBy: user, Now: now})
	case "workspace_user_properties":
		_, err = s.UpsertPreferences(ctx, app.PreferencesRow{ID: id, WorkspaceID: parent, UserID: user, Now: now})
	case "workspace_member_invites":
		_, err = s.CreateInvitations(ctx, []app.InvitationRow{{ID: id, WorkspaceID: parent, Email: user.String() + "@corp.com", Role: shared.RoleMember, CreatedBy: user, Now: now}})
	case "workspace_members":
		err = s.CreateMember(ctx, app.MemberRow{ID: id, WorkspaceID: parent, MemberID: user, Role: shared.RoleMember, CreatedBy: user, Now: now})
	default:
		t.Fatalf("unknown fixture table %s", table)
	}
	if err != nil {
		t.Fatal(err)
	}
	if deleted != nil {
		exec(t, pool, "UPDATE "+table+" SET deleted_at=$2 WHERE id=$1", id, *deleted)
	}
}
