package postgresadapter

import (
	"context"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ScopeRevision is called only for a complete host deletion. A partial
// directory would silently miss cross-project edges or user-owned rows.
func (s *Store) ScopeRevision(ctx context.Context, workspace, project uuid.UUID, lock bool, live []uuid.UUID) (string, int, error) {
	if err := ctx.Err(); err != nil {
		return "", 0, err
	}
	a, err := shared.RequireActor(ctx)
	if err != nil || a.GrantID == uuid.Nil() || !shared.ProjectScoped(ctx) || workspace == uuid.Nil() {
		return "", 0, shared.ErrNotVisible
	}
	own, ok := shared.ProjectBoundary(ctx, a.UserID, workspace, project)
	if !ok || own || project != uuid.Nil() && !slices.Contains(live, project) {
		return "", 0, shared.ErrNotVisible
	}
	for _, id := range live {
		if own, ok := shared.ProjectBoundary(ctx, a.UserID, workspace, id); id == uuid.Nil() || !ok || own {
			return "", 0, shared.ErrNotVisible
		}
	}
	target := live
	if project != uuid.Nil() {
		target = []uuid.UUID{project}
	}
	q := s.queries(ctx)
	var locked int64
	if lock {
		if _, ok := postgres.Tx(ctx); !ok {
			return "", 0, shared.ErrNotVisible
		}
		locked, err = q.LockAdminIssueScope(ctx, gen.LockAdminIssueScopeParams{ProjectIds: target, OwnOnly: own, ActorID: a.UserID})
		if err != nil {
			return "", 0, err
		}
	}
	v, err := q.AdminIssueScope(ctx, gen.AdminIssueScopeParams{
		WorkspaceID: workspace, ActorID: a.UserID, Entire: project == uuid.Nil(), OwnOnly: own, ProjectIds: target, LiveIds: live,
	})
	if err != nil {
		return "", 0, err
	}
	if len(v.Stamp) != 64 || v.IssueCount < 0 || lock && locked != v.IssueCount {
		return "", 0, shared.ErrNotVisible
	}
	return v.Stamp, int(v.IssueCount), nil
}
