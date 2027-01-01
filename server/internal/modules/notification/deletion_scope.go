package notification

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// DeletionScopeStamp is opaque, including for personal records.
func (p Provided) DeletionScopeStamp(ctx context.Context, ws uuid.UUID, projects []uuid.UUID) (string, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil || actor.GrantID == uuid.Nil() || !shared.ProjectScoped(ctx) {
		return "", shared.ErrNotVisible
	}
	var own bool
	for _, id := range projects {
		restricted, ok := shared.ProjectBoundary(ctx, actor.UserID, ws, id)
		if !ok || id == uuid.Nil() {
			return "", shared.ErrNotVisible
		}
		own = own || restricted
	}
	if own {
		return "", shared.ErrNotVisible
	}
	return p.store.DeletionScopeStamp(ctx, projects, actor.UserID, own)
}
