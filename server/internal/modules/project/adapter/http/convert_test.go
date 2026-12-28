package httpadapter

import (
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

func TestEveryFieldOfTheLogoAndThePreferencesCrosses(t *testing.T) {
	sharedtest.EveryFieldCrosses(t, logoOut, logoIn)
	sharedtest.EveryFieldCrosses(t, preferencesOut, func(p gen.ProjectPreferences) domain.Preferences {
		return domain.Preferences{}.Apply(preferencesIn(&gen.ProjectPreferencesUpdate{Navigation: &p.Navigation, SortOrder: &p.SortOrder,
			Filters: &p.Filters, DisplayFilters: &p.DisplayFilters, DisplayProperties: &p.DisplayProperties}))
	})
}
