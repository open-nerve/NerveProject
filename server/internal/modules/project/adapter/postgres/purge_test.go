package postgresadapter_test

import (
	"context"
	"fmt"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge/purgetest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// purgedTables are the module's tables in the order they are purged, children
// first.
var purgedTables = []string{"project_user_properties", "project_members", "labels", "states", "projects"}

func TestModulePurge(t *testing.T) {
	for _, table := range purgedTables {
		t.Run(table, func(t *testing.T) {
			s, pool := newStore(t)
			parent := purgeParent(t, s, pool)
			purgetest.Table{Name: table, Pool: pool, Tx: postgres.NewTxManager(pool, time.Second), Purger: project.Provide(pool, nil).Purger, Now: now,
				Insert: func(n int, deleted *time.Time) { purgeRow(t, s, pool, table, purgetest.ID(n), parent, nil, deleted) }}.Check(t)
		})
	}
	if tables := project.Provide(nil, nil).Purger.Tables(); !slices.Equal(tables, purgedTables) {
		t.Errorf("purges %q, want %q", tables, purgedTables)
	}
	t.Run("child before parent direct counts", func(t *testing.T) {
		s, pool := newStore(t)
		cutoff, old := now.Add(-60*24*time.Hour), now.Add(-61*24*time.Hour)
		parent := purgeParent(t, s, pool)
		root := purgetest.ID(90)
		purgeRow(t, s, pool, "projects", root, parent, nil, &old)
		purgeRow(t, s, pool, "project_user_properties", purgetest.ID(91), root, nil, &old)
		purgeRow(t, s, pool, "project_members", purgetest.ID(92), root, nil, &old)
		labelParent := purgetest.ID(95)
		purgeRow(t, s, pool, "labels", labelParent, root, nil, &old)
		purgeRow(t, s, pool, "labels", purgetest.ID(93), root, &labelParent, &old)
		purgeRow(t, s, pool, "states", purgetest.ID(94), root, nil, &old)
		count, err := purgetest.All(t.Context(), project.Provide(pool, nil).Purger, cutoff, 1)
		if err != nil || count != 6 {
			t.Fatalf("child-before-parent direct count=%d,%v; want 6 (no CASCADE stealing eligible rows)", count, err)
		}
	})
	t.Run("old parent cascades recent children", func(t *testing.T) {
		s, pool := newStore(t)
		cutoff, old, recent := now.Add(-60*24*time.Hour), now.Add(-61*24*time.Hour), now.Add(-59*24*time.Hour)
		parent := purgeParent(t, s, pool)
		root := purgetest.ID(90)
		purgeRow(t, s, pool, "projects", root, parent, nil, &old)
		purgeRow(t, s, pool, "project_user_properties", purgetest.ID(91), root, nil, &recent)
		purgeRow(t, s, pool, "project_members", purgetest.ID(92), root, nil, &recent)
		labelParent := purgetest.ID(95)
		purgeRow(t, s, pool, "labels", labelParent, root, nil, &recent)
		purgeRow(t, s, pool, "labels", purgetest.ID(93), root, &labelParent, &recent)
		purgeRow(t, s, pool, "states", purgetest.ID(94), root, nil, &recent)
		count, err := purgetest.All(t.Context(), project.Provide(pool, nil).Purger, cutoff, 1)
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
	w := newWorkspace(t, pool, uuid.NewV7().String())
	user := newAccount(t, pool, uuid.NewV7().String()+"@corp.com")
	return newProject(t, s, w, "Parent", "PARENT", user)
}

func purgeRow(t *testing.T, s *postgresadapter.Store, pool *pgxpool.Pool, table string, id, parent uuid.UUID, labelParent *uuid.UUID, deleted *time.Time) {
	t.Helper()
	ctx := context.Background()
	var workspace uuid.UUID
	if err := pool.QueryRow(ctx, "SELECT workspace_id FROM projects WHERE id=$1", parent).Scan(&workspace); err != nil {
		t.Fatal(err)
	}
	user := newAccount(t, pool, uuid.NewV7().String()+"@corp.com")
	name := fmt.Sprintf("P%x", id[10:])
	var err error
	switch table {
	case "projects":
		err = s.CreateProject(ctx, app.ProjectRow{ID: id, WorkspaceID: workspace, Name: name, Identifier: fmt.Sprintf("P%X", id[12:]), Network: domain.NetworkPublic, Timezone: "UTC", CreatedBy: user, Now: now})
	case "project_user_properties":
		err = s.EnsurePreferences(ctx, app.PreferencesRow{ID: id, WorkspaceID: workspace, ProjectID: parent, UserID: user, CreatedBy: user, Now: now})
	case "project_members":
		err = s.CreateMember(ctx, app.MemberRow{ID: id, WorkspaceID: workspace, ProjectID: parent, MemberID: user, Role: shared.RoleMember, CreatedBy: user, Now: now})
	case "labels":
		_, err = s.CreateLabel(ctx, app.LabelRow{ID: id, WorkspaceID: workspace, ProjectID: parent, ParentID: labelParent, Name: name, CreatedBy: user, Now: now})
	case "states":
		_, err = s.CreateState(ctx, app.StateRow{ID: id, WorkspaceID: workspace, ProjectID: parent, State: domain.NewState{Name: name, Color: "#123456", Group: domain.GroupBacklog}, CreatedBy: user, Now: now})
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
