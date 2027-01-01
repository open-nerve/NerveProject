package workspace

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
)

type PublicName = app.PublicName

// ProjectNames is for accounts already selected by the restricted project
// member read. It does not list workspace memberships.
func (m *Module) ProjectNames(ctx context.Context, ids []uuid.UUID) ([]PublicName, error) {
	return m.members.ProjectNames(ctx, ids)
}
