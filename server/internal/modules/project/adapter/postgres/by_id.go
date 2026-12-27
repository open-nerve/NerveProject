package postgresadapter

import (
	"context"
	"fmt"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
)

// The reads and the locks of undeleted projects by their ids (by_id.sql), in
// the transaction ctx carries: one that is not there, or is deleted, also one
// deleted while its lock waited, is not found, or not among the answered.

// FindProject reads the project id without a lock.
func (s *Store) FindProject(ctx context.Context, id uuid.UUID) (app.ProjectFacts, bool, error) {
	return one(s.FindProjects, ctx, id)
}

// FindProjects reads the projects ids without a lock.
func (s *Store) FindProjects(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]app.ProjectFacts, error) {
	rows, err := s.queries(ctx).FindProjects(ctx, ids)
	return projectFacts(rows, err, "find", ids)
}

// LockProject locks the project id FOR NO KEY UPDATE, its workspace not
// locked, and reads it.
func (s *Store) LockProject(ctx context.Context, id uuid.UUID) (app.ProjectFacts, bool, error) {
	return one(s.LockProjects, ctx, id)
}

// LockProjects locks the projects ids so, in one statement, in id order.
func (s *Store) LockProjects(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]app.ProjectFacts, error) {
	rows, err := s.queries(ctx).LockProjects(ctx, ids)
	return projectFacts(rows, err, "lock", ids)
}

// ShareProject locks the project id FOR SHARE, its workspace not locked, and
// reads it.
func (s *Store) ShareProject(ctx context.Context, id uuid.UUID) (app.ProjectFacts, bool, error) {
	return one(s.ShareProjects, ctx, id)
}

// ShareProjects locks the projects ids so, in one statement, in id order.
func (s *Store) ShareProjects(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]app.ProjectFacts, error) {
	rows, err := s.queries(ctx).ShareProjects(ctx, ids)
	return projectFacts(rows, err, "share", ids)
}

// one is read's answer for the project id alone.
func one(read func(context.Context, []uuid.UUID) (map[uuid.UUID]app.ProjectFacts, error), ctx context.Context, id uuid.UUID) (app.ProjectFacts, bool, error) {
	found, err := read(ctx, []uuid.UUID{id})
	p, ok := found[id]
	return p, ok, err
}

// projectFacts are the rows of one of the three statements, by project.
func projectFacts[R gen.FindProjectsRow | gen.LockProjectsRow | gen.ShareProjectsRow](rows []R, err error, what string, ids []uuid.UUID) (map[uuid.UUID]app.ProjectFacts, error) {
	if err != nil {
		if len(ids) == 1 {
			return nil, fmt.Errorf("%s project %s: %w", what, ids[0], err)
		}
		return nil, fmt.Errorf("%s %d projects: %w", what, len(ids), err)
	}
	facts := make(map[uuid.UUID]app.ProjectFacts, len(rows))
	for _, row := range rows {
		r := gen.FindProjectsRow(row)
		facts[r.ID] = app.ProjectFacts{ID: r.ID, WorkspaceID: r.WorkspaceID, Identifier: r.Identifier, Archived: r.Archived, Timezone: r.Timezone,
			DefaultAssigneeID: r.DefaultAssigneeID, ArchiveIn: int(r.ArchiveIn), CycleView: r.CycleView, ModuleView: r.ModuleView,
			IssueViewsView: r.IssueViewsView, IntakeView: r.IntakeView}
	}
	return facts, nil
}
