package workspace

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
)

func (m *Module) PageSettings(ctx context.Context, slug string) (string, int, error) {
	v, err := m.uc.GetPreferences.Execute(ctx, slug)
	return v.NavigationControl, v.NavigationProjectLimit, err
}
func (m *Module) SavePageSettings(ctx context.Context, slug, layout string, limit int) error {
	_, err := m.uc.UpdatePreferences.Execute(ctx, slug, domain.PreferencesPatch{NavigationControl: &layout, NavigationProjectLimit: &limit})
	return err
}
