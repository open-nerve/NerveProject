package app

import (
	"context"
	"maps"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func (q Query) FullProjects() []Project {
	if q.unfiltered != nil {
		return q.unfiltered
	}
	return q.Projects
}

func (q Query) PersonalScope(ctx context.Context) context.Context {
	var grants []shared.ProjectGrant
	for _, p := range q.FullProjects() {
		grants = append(grants, shared.ProjectGrant{ProjectID: p.ID, OwnOnly: p.OwnOnly})
	}
	return shared.WithProjectScope(ctx, q.User, q.Workspace, grants)
}

// PersonalStep is used only after a tool-specific read has validated the
// native target. No names, roles or membership epochs come from the model.
func PersonalStep(q Query, s NativeStep, impact NativeImpact, key, summary string, extra ...uuid.UUID) (PlannedStep, error) {
	var empty PlannedStep
	if s.Area == "" || s.Right == "" || s.Workspace != q.Workspace || summary == "" || impact.Stamp == "" || s.Expected != "" && s.Expected != impact.Stamp {
		return empty, shared.ErrNotVisible
	}
	entire := s.Project == uuid.Nil() || slices.Contains(extra, uuid.Nil())
	if entire && !q.AllProjects {
		return empty, shared.ErrNotVisible
	}
	s.Expected = impact.Stamp
	step := PlannedStep{RequiresComplete: entire, Command: s, Impact: impact, Key: key, Summary: summary}
	selected := false
	for _, p := range q.Projects {
		if (s.Project == uuid.Nil() || p.ID == s.Project) && p.Keys[q.Right] && p.Keys[s.Right] {
			selected = true
		}
	}
	if !selected {
		return empty, shared.ErrNotVisible
	}
	want := map[uuid.UUID]bool{}
	if s.Project != uuid.Nil() {
		want[s.Project] = true
	}
	for _, id := range append(slices.Clone(impact.Projects), extra...) {
		if id != uuid.Nil() {
			want[id] = true
		}
	}
	for _, p := range q.FullProjects() {
		if !want[p.ID] && !entire {
			continue
		}
		if len(p.Keys) == 0 {
			return empty, shared.ErrNotVisible
		}
		step.Limits = append(step.Limits, domain.Limit{Project: p.ID, Epoch: p.Epoch, OwnOnly: p.OwnOnly, Keys: maps.Clone(p.Keys)})
		delete(want, p.ID)
	}
	if len(want) > 0 || len(step.Limits) == 0 {
		return empty, shared.ErrNotVisible
	}
	return step, nil
}
