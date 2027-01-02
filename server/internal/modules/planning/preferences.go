package planning

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/planning/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func (m *Module) PageSettings(ctx context.Context, id uuid.UUID, cycle bool) (shared.ListDisplayFilters, shared.ListDisplayProperties, error) {
	if cycle {
		v, err := m.uc.GetCyclePreferences.Execute(ctx, id)
		return v.DisplayFilters, v.DisplayProperties, err
	}
	v, err := m.uc.GetModulePreferences.Execute(ctx, id)
	return v.DisplayFilters, v.DisplayProperties, err
}
func (m *Module) SavePageSettings(ctx context.Context, id uuid.UUID, cycle bool, f shared.ListDisplayFilters, p shared.ListDisplayProperties) error {
	if cycle {
		_, err := m.uc.UpdateCyclePreferences.Execute(ctx, id, domain.CyclePreferencesPatch{DisplayFilters: &f, DisplayProperties: &p})
		return err
	}
	_, err := m.uc.UpdateModulePreferences.Execute(ctx, id, domain.ModulePreferencesPatch{DisplayFilters: &f, DisplayProperties: &p})
	return err
}
