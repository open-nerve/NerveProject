package httpadapter

import (
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/planning/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

func TestEveryFieldOfThePreferencesCrosses(t *testing.T) {
	sharedtest.EveryFieldCrosses(t, cyclePreferences, func(p gen.CyclePreferences) domain.CyclePreferences {
		return domain.CyclePreferences{}.Apply(cyclePreferencesIn(&gen.CyclePreferencesUpdate{
			Filters: &p.Filters, DisplayFilters: &p.DisplayFilters, DisplayProperties: &p.DisplayProperties}))
	})
	sharedtest.EveryFieldCrosses(t, modulePreferences, func(p gen.ModulePreferences) domain.ModulePreferences {
		return domain.ModulePreferences{}.Apply(modulePreferencesIn(&gen.ModulePreferencesUpdate{
			Filters: &p.Filters, DisplayFilters: &p.DisplayFilters, DisplayProperties: &p.DisplayProperties}))
	})
}
