package app_test

import (
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
)

func TestOrderedPermissionsUsesStrongestModeFirst(t *testing.T) {
	t.Parallel()
	one, two := uuid.UUID{1}, uuid.UUID{2}
	a, b := uuid.UUID{3}, uuid.UUID{4}
	want := []app.PermissionLock{{WorkspaceID: one, UserID: a, Exclusive: true}, {WorkspaceID: one, UserID: b}, {WorkspaceID: two, UserID: a}, {WorkspaceID: two, UserID: b, Exclusive: true}}
	raw := []app.PermissionLock{want[3], {WorkspaceID: one, UserID: a}, want[1], want[2], want[1], want[0], {WorkspaceID: two, UserID: b}}
	before := slices.Clone(raw)
	got, err := app.OrderedPermissions(raw)
	if err != nil || !slices.Equal(got, want) || !slices.Equal(raw, before) {
		t.Fatalf("locks %v gave %v (%v), want %v with no input mutation", raw, got, err, want)
	}
	for _, bad := range []app.PermissionLock{{UserID: a}, {WorkspaceID: one}} {
		if got, err := app.OrderedPermissions(append(raw, bad)); err == nil || len(got) != 0 {
			t.Fatalf("invalid lock %+v returned %v, %v", bad, got, err)
		}
	}
}
