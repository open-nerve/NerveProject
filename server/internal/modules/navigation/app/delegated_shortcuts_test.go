package app

import (
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/domain"
)

func TestControlledShortcutsIncludeInvisibleRows(t *testing.T) {
	t.Parallel()
	web, hidden := uuid.NewV7(), uuid.NewV7()
	cmd := ShortcutChange{Project: web, Scope: []uuid.UUID{web}}
	child := domain.Favorite{ProjectID: &hidden}
	if cmd.coversFavorites([]domain.Favorite{{}, child}) {
		t.Fatal("hidden folder content")
	}
	recent := []domain.RecentVisit{{ProjectID: web}, {ProjectID: hidden}}
	if cmd.coversVisits(recent) {
		t.Fatal("hidden visit")
	}
	cmd.Scope = append(cmd.Scope, hidden)
	if !cmd.coversFavorites([]domain.Favorite{{}, child}) || !cmd.coversVisits(recent) {
		t.Fatal("covered records")
	}
}
