package shared

import (
	"context"
	"uuid"
)

type projectScopeKey struct{}

type projectScope struct {
	user, workspace uuid.UUID
	ownOnly         map[uuid.UUID]bool
}

// WithProjectScope adds an upper bound on native reads for this caller.
// Workspace checks still need their own native rule. A nested read can
// narrow the set or require ownership, never exchange or widen it.
func WithProjectScope(ctx context.Context, user, workspace uuid.UUID, projects []ProjectGrant) context.Context {
	s := projectScope{user: user, workspace: workspace, ownOnly: make(map[uuid.UUID]bool, len(projects))}
	if _, ok := ProjectBoundary(ctx, user, workspace, uuid.Nil()); !ok {
		s.user = uuid.Nil()
	}
	for _, p := range projects {
		if own, ok := ProjectBoundary(ctx, user, workspace, p.ProjectID); ok && p.ProjectID != uuid.Nil() {
			s.ownOnly[p.ProjectID] = s.ownOnly[p.ProjectID] || p.OwnOnly || own
		}
	}
	return context.WithValue(ctx, projectScopeKey{}, s)
}

// ProjectBoundary reports the additional ownership requirement and whether
// the target is in scope. Without an attached scope only native rules apply.
func ProjectBoundary(ctx context.Context, user, workspace, project uuid.UUID) (ownOnly, allowed bool) {
	s, restricted := ctx.Value(projectScopeKey{}).(projectScope)
	if !restricted {
		return false, true
	}
	if s.user != user || s.workspace != workspace || user == uuid.Nil() || workspace == uuid.Nil() {
		return false, false
	}
	if project == uuid.Nil() {
		return false, true
	}
	ownOnly, allowed = s.ownOnly[project]
	return ownOnly, allowed
}

// ProjectScoped distinguishes a constrained request (even an empty one)
// from an ordinary native request for stricter target resolution.
func ProjectScoped(ctx context.Context) bool {
	_, ok := ctx.Value(projectScopeKey{}).(projectScope)
	return ok
}
