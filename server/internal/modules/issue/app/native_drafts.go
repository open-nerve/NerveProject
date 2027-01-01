package app

import (
	"context"
	"encoding/json"
	"maps"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type DraftFileEffect struct {
	ID                 uuid.UUID
	Revision           int64
	Bound, Ready, Move bool
}
type draftIntent struct {
	Slug        string
	SetProject  bool
	Destination uuid.UUID
	Fields      []string
}

// The draft owner retains the full source JSON. A controlled patch can
// modify only named properties. Existing extension keys survive losslessly.
func mergeDraft(d domain.Draft, s NativeStep, fields []string) (json.RawMessage, error) {
	m := map[string]json.RawMessage{}
	if len(d.Payload) != 0 {
		if err := json.Unmarshal(d.Payload, &m); err != nil || m == nil {
			return nil, invalidNative("draft")
		}
	}
	values := map[string]any{"name": s.Title, "description_html": nativeText(s.Description), "state_id": s.State, "priority": s.Priority,
		"start_date": s.Start, "target_date": s.Due, "assignee_ids": s.Assignees, "label_ids": s.Labels, "parent_id": s.Parent, "cycle_id": s.Cycle, "module_ids": s.Modules}
	for _, k := range fields {
		v, ok := values[k]
		if !ok {
			return nil, invalidNative("fields")
		}
		b, err := json.Marshal(v)
		if err != nil {
			return nil, err
		}
		m[k] = b
	}
	raw, err := json.Marshal(m)
	if err != nil {
		return nil, err
	}
	return raw, domain.CheckDraftPayload(raw)
}

func (p *nativePlan) draft(ctx context.Context) error {
	s, u := p.step, p.u
	var intent draftIntent
	if err := json.Unmarshal(s.Payload, &intent); err != nil {
		return invalidNative("draft")
	}
	actor := p.actor
	if intent.SetProject {
		if _, ok := shared.ProjectBoundary(ctx, actor.UserID, s.Workspace, intent.Destination); !ok || intent.Destination == uuid.Nil() {
			return shared.ErrNotVisible
		}
	}
	locks := u.CreateDraft.d.Locks
	var w draftWrite
	if s.Right == "B.create" {
		id, ok, err := u.CreateDraft.d.Workspaces.WorkspaceBySlug(ctx, intent.Slug)
		if err != nil {
			return err
		}
		if !ok || s.Resource != uuid.Nil() || id != s.Workspace {
			return shared.ErrNotVisible
		}
		w = draftWrite{WorkspaceID: s.Workspace, SetProject: true, ProjectID: present(s.Project)}
	} else {
		w = draftWrite{DraftID: present(s.Resource), SetProject: intent.SetProject, ProjectID: present(intent.Destination)}
		if w.DraftID == nil || intent.SetProject && s.Right != "B.update" {
			return shared.ErrNotVisible
		}
	}
	scope, err := locks.precheck(ctx, actor, w)
	if err != nil {
		return err
	}
	if scope.workspace != s.Workspace {
		return shared.ErrNotVisible
	}
	p.Projects = scope.projects
	var d domain.Draft
	if scope.before != nil {
		d = *scope.before
		if !sameDraftProject(d.ProjectID, present(s.Project)) {
			return shared.ErrNotVisible
		}
		if revision(d.UpdatedAt) != s.Revision {
			return invalidNative("revision")
		}
		p.Revision = s.Revision
		p.facts = append(p.facts, d.Payload)
		if d.ProjectID != nil {
			if err := locks.allowProject(ctx, actor, s.Workspace, *d.ProjectID); err != nil {
				return err
			}
		}
	}
	q := DraftAssetRequest{ActorID: actor.UserID, WorkspaceID: s.Workspace, DraftID: s.Resource, OldProjectID: d.ProjectID, NewProjectID: d.ProjectID, Publish: s.Right == "B.publish"}
	if w.SetProject {
		q.NewProjectID = w.ProjectID
	}
	switch s.Right {
	case "B.create", "B.update":
		if err := p.draftSave(ctx, d, intent, &q); err != nil {
			return err
		}
	case "B.publish":
		if err := p.draftPublish(ctx, d, &q); err != nil {
			return err
		}
	case "B.delete":
		p.Fields = []string{"deleted"}
		p.invoke = func(ctx context.Context) error { return u.DeleteDraft.Execute(ctx, d.ID) }
	default:
		return shared.ErrNotVisible
	}
	if scope.before == nil {
		return nil
	}
	remove := s.Right == "B.delete"
	inspect := func(ctx context.Context, lock bool) ([]DraftFileEffect, error) {
		return p.resources.DraftEffects(ctx, q, lock, remove, u.DeleteDraft.d.Clock.Now())
	}
	files, err := inspect(ctx, false)
	if err != nil {
		return err
	}
	p.facts = append(p.facts, files)
	for _, f := range files {
		if remove || f.Move {
			p.Files = append(p.Files, f.ID)
		}
		if f.Move {
			p.bindings++
			p.Changed = true
		}
	}
	p.extraLock = func(ctx context.Context) error {
		locked, err := inspect(ctx, true)
		if err != nil {
			return err
		}
		if !slices.Equal(files, locked) {
			return invalidNative("revision")
		}
		return nil
	}
	return nil
}

func (p *nativePlan) draftSave(ctx context.Context, d domain.Draft, in draftIntent, q *DraftAssetRequest) error {
	s, u := p.step, p.u
	raw, err := mergeDraft(d, s, in.Fields)
	if err != nil {
		return err
	}
	cleaned, images, err := cleanDraft(raw, u.CreateDraft.d.Sanitizer)
	if err != nil {
		return err
	}
	q.ImageIDs = images
	p.Fields = slices.Clone(in.Fields)
	if in.SetProject {
		p.Fields = append(p.Fields, "project")
	}
	if s.Right == "B.create" {
		p.invoke = func(ctx context.Context) error {
			_, err := u.CreateDraft.Execute(ctx, in.Slug, domain.NewDraft{ProjectID: q.NewProjectID, Payload: cleaned})
			return err
		}
		return nil
	}
	old, current := map[string]json.RawMessage{}, map[string]json.RawMessage{}
	if json.Unmarshal(d.Payload, &old) != nil || json.Unmarshal(cleaned, &current) != nil {
		return invalidNative("draft")
	}
	if slices.Contains(in.Fields, "description_html") {
		var html string
		if raw, ok := old["description_html"]; ok {
			if json.Unmarshal(raw, &html) != nil || len(u.CreateDraft.d.Sanitizer.Clean(html).ImageIDs) > 0 {
				return invalidNative("description")
			}
		}
	} else if !sameDraftValue(old["description_html"], current["description_html"]) {
		return invalidNative("description")
	}
	p.Changed = !sameDraftProject(q.OldProjectID, q.NewProjectID) || !maps.EqualFunc(old, current, sameDraftValue)
	patch := domain.DraftPatch{Base: &d.UpdatedAt, SetPayload: true, Payload: cleaned, SetProject: in.SetProject, ProjectID: q.NewProjectID}
	p.invoke = func(ctx context.Context) error { _, err := u.UpdateDraft.Execute(ctx, d.ID, patch); return err }
	return nil
}

func sameDraftValue(a, b json.RawMessage) bool {
	if len(a) == 0 || len(b) == 0 {
		return len(a) == len(b)
	}
	left, err := json.Marshal(a)
	if err != nil {
		return false
	}
	right, err := json.Marshal(b)
	return err == nil && slices.Equal(left, right)
}

func (p *nativePlan) draftPublish(ctx context.Context, d domain.Draft, q *DraftAssetRequest) error {
	s, u := p.step, p.u.PublishDraft
	if d.ProjectID == nil {
		return invalidNative("project")
	}
	if err := p.h.refuseArchivedProject(); err != nil {
		return err
	}
	grant, err := u.d.Locks.base.seeProject(ctx, p.actor, domain.ActionCreate, s.Project)
	if err != nil {
		return err
	}
	p.h.grant = grant
	in, err := u.d.Decoder.DecodeCreatePayload(d.Payload)
	if err != nil {
		return invalidNative("draft")
	}
	in, err = domain.CheckNewIssue(in)
	if err != nil {
		return err
	}
	creation := u.d.Creation
	c, err := creation.check(ctx, p.h, p.actor.UserID, s.Project, in, asAsked)
	if err != nil {
		return err
	}
	if err := refuseEnded(ctx, creation.d.Planning, s.Project, c.cycle, p.u.CreateDraft.d.Clock.Now()); err != nil {
		return err
	}
	clean := creation.d.Sanitizer.Clean(*in.DescriptionHTML)
	q.ImageIDs = clean.ImageIDs
	mentions, subscribers, err := descriptionTargets(ctx, creation.d.Members, s.Project, &p.actor.UserID, clean.MentionIDs)
	if err != nil {
		return err
	}
	p.State, p.Assignees, p.Start, p.Due = c.state.ID, c.assignees, nativeDay(in.StartDate), nativeDay(in.TargetDate)
	p.DefaultAssignee = len(in.AssigneeIDs) == 0 && len(c.assignees) > 0
	p.DefaultState = in.StateID == nil
	p.Users = append(p.Users, c.assignees...)
	p.Users = append(p.Users, subscribers...)
	p.Users = append(p.Users, mentions...)
	p.Fields = []string{"title"}
	for _, f := range []struct {
		name   string
		active bool
	}{
		{"description", clean.HTML != ""}, {"state", in.StateID != nil}, {"priority", *in.Priority != "none"},
		{"parent", in.ParentID != nil}, {"assignees", len(in.AssigneeIDs) > 0}, {"labels", len(c.labels) > 0},
		{"cycle", c.cycle != nil}, {"modules", len(c.modules) > 0}, {"start", in.StartDate != nil}, {"due", in.TargetDate != nil}, {"mentions", len(clean.MentionIDs) > 0},
	} {
		if f.active {
			p.Fields = append(p.Fields, f.name)
		}
	}
	p.facts = append(p.facts, c.state, c.parentName, c.cycle, c.modules, c.labelNames, mentions)
	p.invoke = func(ctx context.Context) error { _, err := u.Execute(ctx, d.ID); return err }
	return nil
}
