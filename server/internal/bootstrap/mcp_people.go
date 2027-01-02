package bootstrap

import (
	"context"
	"slices"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type mcpDirectory struct{ composition }

func (c composition) mcpPeople(ctx context.Context, q mcp.Query) (mcp.Answer, error) {
	if _, ok := postgres.Tx(ctx); !ok {
		return mcp.Answer{}, shared.Unauthenticated()
	}
	return (mcp.Contracts{}).People(ctx, q, purposeDirectory{mcpDirectory{c}, q.Workspace})
}

func (d mcpDirectory) Settings(ctx context.Context, id uuid.UUID) (mcp.ProjectSettings, error) {
	p, err := d.live.project.ScopedProject(ctx, id)
	if err != nil {
		return mcp.ProjectSettings{}, err
	}
	current := func(id *uuid.UUID) uuid.UUID {
		if id != nil && slices.Contains(p.MemberIDs, *id) {
			return *id
		}
		return uuid.Nil()
	}
	return mcp.ProjectSettings{
		Name: p.Name, Identifier: p.Identifier, Timezone: p.Timezone, Archived: p.ArchivedAt != nil, ArchiveIn: p.ArchiveIn,
		Lead: current(p.LeadID), DefaultAssignee: current(p.DefaultAssigneeID), Member: p.MemberRole != nil,
		Cycles: p.CycleView, Modules: p.ModuleView, Views: p.IssueViewsView, Intake: p.IntakeView, GuestViewAll: p.GuestViewAllFeatures,
	}, nil
}

func (d mcpDirectory) Dictionary(ctx context.Context, id uuid.UUID, section string) ([]mcp.ProjectTerm, error) {
	switch section {
	case "active_cycles", "active_modules", "archived_cycles", "archived_modules":
		prefix, plural, _ := strings.Cut(section, "_")
		archived := prefix == "archived"
		kind := strings.TrimSuffix(plural, "s")
		rows, err := d.live.planning.Plans(ctx, id, kind, archived, uuid.Nil())
		if err != nil {
			return nil, err
		}
		var out []mcp.ProjectTerm
		for _, r := range rows {
			if r.Archived == archived {
				out = append(out, mcp.ProjectTerm{ID: r.ID, Name: r.Name})
			}
		}
		return out, nil
	case "cycles", "modules":
		directory := d.planning.IssueDirectory
		lookup := directory.CycleNames
		if section == "modules" {
			lookup = directory.ModuleNames
		}
		rows, err := lookup(ctx, []uuid.UUID{id})
		if err != nil {
			return nil, err
		}
		out := make([]mcp.ProjectTerm, len(rows))
		for i, row := range rows {
			out[i] = mcp.ProjectTerm{ID: row.ID, Name: row.Name}
		}
		return out, nil
	case "states":
		states, err := d.live.project.States(ctx, id)
		if err != nil {
			return nil, err
		}
		out := make([]mcp.ProjectTerm, len(states))
		for i, s := range states {
			out[i] = mcp.ProjectTerm{ID: s.ID, Name: s.Name, Color: s.Color, Group: string(s.Group), Default: s.Default}
		}
		return out, nil
	case "labels":
		labels, err := d.live.project.Labels(ctx, id)
		if err != nil {
			return nil, err
		}
		out := make([]mcp.ProjectTerm, len(labels))
		for i, l := range labels {
			out[i] = mcp.ProjectTerm{ID: l.ID, Name: l.Name, Color: l.Color}
			if l.ParentID != nil {
				out[i].Parent = *l.ParentID
			}
		}
		return out, nil
	}
	return nil, shared.ErrNotVisible
}

func (d mcpDirectory) Members(ctx context.Context, id uuid.UUID, purpose string) ([]mcp.PersonMember, error) {
	members, err := d.live.project.ActiveMembers(ctx, id)
	if err != nil {
		return nil, err
	}
	// As in descriptionTargets, guests stay eligible to be mentioned.
	// OwnOnly controls subscription, not whether someone can be mentioned.
	var mentioned map[uuid.UUID]bool
	if purpose == "mention" && len(members) > 0 {
		ids := make([]uuid.UUID, len(members))
		for i, m := range members {
			ids[i] = m.MemberID
		}
		candidates, err := d.project.Members.IssueMentionMembers(ctx, id, ids)
		if err != nil {
			return nil, err
		}
		mentioned = make(map[uuid.UUID]bool, len(candidates))
		for _, c := range candidates {
			mentioned[c.ID] = true
		}
	}
	out := make([]mcp.PersonMember, 0, len(members))
	for _, m := range members {
		if m.ProjectID != id || mentioned != nil && !mentioned[m.MemberID] {
			continue
		}
		out = append(out, mcp.PersonMember{Account: m.MemberID, ID: m.ID, Role: m.Role, Assignable: issue.CanAssign(m.Role)})
	}
	return out, nil
}

func (d mcpDirectory) Names(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]mcp.PersonProfile, error) {
	names, err := d.live.workspace.ProjectNames(ctx, ids)
	if err != nil {
		return nil, err
	}
	out := make(map[uuid.UUID]mcp.PersonProfile, len(names))
	for _, n := range names {
		out[n.ID] = mcp.PersonProfile{Display: n.Display, Full: strings.TrimSpace(n.First + " " + n.Last)}
	}
	return out, nil
}

type purposeDirectory struct {
	mcpDirectory
	workspace uuid.UUID
}

func (d purposeDirectory) Members(ctx context.Context, id uuid.UUID, purpose string) ([]mcp.PersonMember, error) {
	if purpose != "project_lead" && purpose != "add_to_project" && (purpose != "existing_member" || id != uuid.Nil()) {
		return d.mcpDirectory.Members(ctx, id, purpose)
	}
	active := map[uuid.UUID]bool{}
	if purpose == "add_to_project" {
		members, err := d.live.project.ActiveMembers(ctx, id)
		if err != nil {
			return nil, err
		}
		for _, m := range members {
			active[m.MemberID] = true
		}
	}
	rows, err := d.live.workspace.Directory(ctx, d.workspace)
	if err != nil {
		return nil, err
	}
	out := make([]mcp.PersonMember, 0, len(rows))
	for _, m := range rows {
		if m.WorkspaceID != d.workspace || !m.IsActive || active[m.MemberID] || purpose == "project_lead" && m.Role == shared.RoleGuest {
			continue
		}
		out = append(out, mcp.PersonMember{Account: m.MemberID, ID: m.ID, Role: m.Role})
	}
	return out, nil
}
