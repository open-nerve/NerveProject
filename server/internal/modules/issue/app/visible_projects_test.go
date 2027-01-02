package app_test

import (
	"context"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type visibilityRows []app.VisibleProject

func (rows visibilityRows) Visible(context.Context, uuid.UUID, uuid.UUID) ([]app.VisibleProject, error) {
	return rows, nil
}
func (rows visibilityRows) Historical(context.Context, uuid.UUID, uuid.UUID) ([]app.VisibleProject, error) {
	return rows, nil
}

func TestProjectScopeOrdinaryAndHistorical(t *testing.T) {
	ws, actor := uuid.NewV7(), uuid.NewV7()
	rows := visibilityRows{{ID: uuid.NewV7(), Role: shared.RoleMember}, {ID: uuid.NewV7(), Role: shared.RoleMember}, {ID: uuid.NewV7(), Role: shared.RoleGuest, OwnOnly: true}}
	want := []app.VisibleProject{rows[0], rows[2]}
	want[0].OwnOnly = true
	d := app.ScopedProjects{VisibleProjects: rows}
	for _, load := range []func(context.Context, uuid.UUID, uuid.UUID) ([]app.VisibleProject, error){d.Visible, d.Historical} {
		ctx := shared.WithProjectScope(t.Context(), actor, ws, []shared.ProjectGrant{{ProjectID: rows[2].ID}, {ProjectID: rows[0].ID, OwnOnly: true}})
		if got, err := load(ctx, ws, actor); err != nil || !slices.Equal(got, want) {
			t.Errorf("restricted: %+v %v", got, err)
		}
		if got, err := load(ctx, ws, uuid.NewV7()); err != nil || len(got) != 0 {
			t.Error("shared between users")
		}
		if got, err := load(t.Context(), ws, actor); err != nil || len(got) != 3 || got[0].OwnOnly {
			t.Error("mutated native scope")
		}
	}
}
