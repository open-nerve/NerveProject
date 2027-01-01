package project

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func (m *Module) PageSettings(ctx context.Context, id uuid.UUID) (shared.ListDisplayFilters, shared.ListDisplayProperties, error) {
	v, err := m.uc.GetPreferences.Execute(ctx, id)
	return v.DisplayFilters, v.DisplayProperties, err
}
func (m *Module) SavePageSettings(ctx context.Context, id uuid.UUID, f shared.ListDisplayFilters, p shared.ListDisplayProperties) error {
	_, err := m.uc.UpdatePreferences.Execute(ctx, id, domain.PreferencesPatch{DisplayFilters: &f, DisplayProperties: &p})
	return err
}
