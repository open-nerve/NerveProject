package project

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
)

// These are the same four native reads used by the HTTP handlers. The
// delegated reader supplies an authenticated restricted snapshot, skips
// signed covers and maps facts to its own output before serialization.
func (m *Module) ScopedProject(ctx context.Context, id uuid.UUID) (domain.Project, error) {
	return m.settings.ReadScoped(ctx, id)
}
func (m *Module) ActiveMembers(ctx context.Context, id uuid.UUID) ([]domain.Member, error) {
	return m.uc.ListMembers.Execute(ctx, id)
}
func (m *Module) States(ctx context.Context, id uuid.UUID) ([]domain.State, error) {
	return m.uc.ListStates.Execute(ctx, id)
}
func (m *Module) Labels(ctx context.Context, id uuid.UUID) ([]domain.Label, error) {
	return m.uc.ListLabels.Execute(ctx, id)
}
