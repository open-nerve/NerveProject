package app

import (
	"maps"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// A new project is never added to the old delegation. Only a committed
// step-zero receipt in this exact plan can account for its new scope.
func (a OperationScope) forStep(s PlannedStep, r OperationRecord) OperationScope {
	if r.Tool != "start_project" || s.Command.Area != "admin_project" || len(r.Receipts) == 0 {
		return a
	}
	rc := r.Receipts[0]
	if rc.Step != 0 || rc.Status != "ok" || rc.Code != "J.create" || len(rc.Resources) == 0 {
		return a
	}
	id := rc.Resources[len(rc.Resources)-1]
	if id == uuid.Nil() {
		return a
	}
	if len(a.Excluded) == 1 && a.Excluded[0] == id {
		a.Complete = true
	}
	if _, ok := a.Limits[id]; ok {
		a.Limits = maps.Clone(a.Limits)
		delete(a.Limits, id)
	}
	return a
}

func AdminStep(q Query, s NativeStep, i NativeImpact, key, summary string) (PlannedStep, error) {
	if s.Project != uuid.Nil() {
		if s.Right == "M.add" {
			return PersonalStep(q, s, i, key, summary, uuid.Nil())
		}
		return PersonalStep(q, s, i, key, summary)
	}
	if !q.AllProjects || !q.WorkspaceKeys[q.Right] || !q.WorkspaceKeys[s.Right] || s.Area == "" ||
		s.Workspace != q.Workspace || summary == "" || i.Stamp == "" || s.Expected != "" && s.Expected != i.Stamp {
		return PlannedStep{}, shared.ErrNotVisible
	}
	s.Expected = i.Stamp
	step := PlannedStep{Command: s, RequiresComplete: true, Impact: i, Key: key, Summary: summary, WorkspaceKeys: maps.Clone(q.WorkspaceKeys)}
	for _, p := range q.FullProjects() {
		if len(p.Keys) == 0 {
			return PlannedStep{}, shared.ErrNotVisible
		}
		keys := maps.Clone(p.Keys)
		if q.Tool == "start_project" {
			// Initialization never edits an old project. Keep its identity, epoch,
			// ownership and context checks. Adding the new project necessarily
			// suspends complete-coverage rights like delete and mark-all.
			maps.DeleteFunc(keys, func(k string, _ bool) bool { return !strings.HasPrefix(k, "C.") && k != "R.project" })
			if len(keys) == 0 {
				return PlannedStep{}, shared.ErrNotVisible
			}
		}
		step.Limits = append(step.Limits, domain.Limit{Project: p.ID, Epoch: p.Epoch, OwnOnly: p.OwnOnly, Keys: keys})
	}
	return step, nil
}
