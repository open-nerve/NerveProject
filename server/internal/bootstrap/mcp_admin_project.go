package bootstrap

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type adminProjectPort struct{ mcpDirectory }

func (c composition) prepareProjectAdmin(ctx context.Context, q mcp.Query) (mcp.OperationPlan, mcp.Answer, error) {
	return (mcp.Contracts{}).PlanProjectAdmin(q.PersonalScope(ctx), q, adminProjectPort{mcpDirectory{c}})
}

func (p adminProjectPort) CheckProjectCommand(ctx context.Context, s mcp.NativeStep) (mcp.ProjectCheck, error) {
	return p.inspect(ctx, s, false)
}

func projectStamp(data ...any) string {
	body, err := json.Marshal(data)
	if err != nil {
		return ""
	}
	hash := sha256.Sum256(body)
	return hex.EncodeToString(hash[:])
}

func (p adminProjectPort) inspect(ctx context.Context, s mcp.NativeStep, lock bool) (mcp.ProjectCheck, error) {
	var check mcp.ProjectCheck
	var d mcp.ProjectPayload
	actor, err := shared.RequireActor(ctx)
	if err != nil || actor.GrantID == uuid.Nil() || s.Area != "admin_project" || json.Unmarshal(s.Payload, &d) != nil {
		return check, shared.ErrNotVisible
	}
	c := project.AdminCommand(d.Command)
	if c.Workspace != s.Workspace || c.Project != s.Project || s.Right != c.Right {
		return check, shared.ErrNotVisible
	}
	if _, ok := shared.ProjectBoundary(ctx, actor.UserID, s.Workspace, s.Project); !ok {
		return check, shared.ErrNotVisible
	}
	// Expected is the digest of the fully resolved command and its impact,
	// never a client-supplied version or the digest of an earlier preview.
	s.Expected = ""
	facts := []any{actor.UserID, s}
	i := mcp.NativeImpact{Changed: true}
	var people []uuid.UUID
	if d.SetupIndex > 0 {
		if c.Project != uuid.Nil() || d.SetupIdentifier == "" || d.SetupTimezone == "" {
			return check, shared.ErrNotVisible
		}
		if s.Right == "W.create" {
			if err := issue.NativeStep(s).CheckSetupIssue(); err != nil {
				return check, err
			}
			i.DefaultState = d.StateStep == 0
			i.Start, i.Due = s.Start, s.Due
			i.Assignees = s.Assignees
			people = slices.Clone(s.Assignees)
		} else if err := c.CheckSetup(); err != nil {
			return check, err
		}
		check.Identifier, check.Timezone = d.SetupIdentifier, d.SetupTimezone
	} else {
		v, err := p.live.project.InspectAdministration(ctx, c)
		if err != nil {
			return check, err
		}
		facts = append(facts, v.Stamp)
		check.Name, check.Identifier, check.Timezone, check.ResourceName, check.JoinRole = v.Name, v.Identifier, v.Timezone, v.ResourceName, v.JoinRole
		i.Changed = v.Changed
		switch s.Right {
		case "J.create":
			i.Users = []uuid.UUID{actor.UserID}
			if c.SetLead {
				m, active, err := p.workspace.OAuthMembership(ctx, c.Workspace, c.Lead)
				if err != nil {
					return check, err
				}
				if !active || m.Role != shared.RoleAdmin && m.Role != shared.RoleMember {
					return check, shared.ErrNotVisible
				}
				facts = append(facts, m.Epoch, m.Role)
				people = append(people, c.Lead)
				i.Users = append(i.Users, c.Lead)
			}
		case "J.join", "J.leave":
			i.Users = []uuid.UUID{actor.UserID}
		case "J.update", "J.archive", "J.unarchive", "J.delete":
			i.Users = slices.Clone(v.Members)
			if c.Lead != uuid.Nil() {
				people = append(people, c.Lead)
			}
			if c.Assignee != uuid.Nil() {
				people = append(people, c.Assignee)
			}
			if s.Right == "J.delete" {
				i.Users = slices.Clone(v.RowOwners)
				check.ActiveMembers = len(v.Members)
				live, _, err := p.project.AdminWorkspaceProjects(ctx, s.Workspace)
				if err != nil {
					return check, err
				}
				items, count, err := p.issue.ScopeRevision(ctx, s.Workspace, s.Project, live...)
				if err != nil {
					return check, err
				}
				other, err := p.composition.cascadeStamp(ctx, s.Workspace, []uuid.UUID{s.Project}, false)
				if err != nil {
					return check, err
				}
				i.Count = count
				files, err := p.asset.ScopeEffects(ctx, s.Workspace, s.Project, lock)
				if err != nil {
					return check, err
				}
				for _, f := range files {
					i.Files = append(i.Files, f.ID)
				}
				facts = append(facts, items, other, files)
			}
		case "J.delete_workflow":
			if c.Kind == "label" {
				links, err := p.issue.LabelDetachments(ctx, v.Labels)
				if err != nil {
					return check, err
				}
				i.Count, i.Targets = len(links), v.Labels
				facts = append(facts, links)
			}
		}
		if c.SetParent {
			i.RelatedKey = "无"
			if c.Parent != uuid.Nil() {
				rows, err := p.Dictionary(ctx, s.Project, "labels")
				if err != nil {
					return check, err
				}
				found := false
				for _, row := range rows {
					if row.ID == c.Parent {
						i.RelatedKey = row.Name
						found = true
						break
					}
				}
				if !found {
					return check, shared.ErrNotVisible
				}
			}
		}
	}
	if len(people) > 0 {
		profiles, err := p.Names(ctx, people)
		if err != nil {
			return check, err
		}
		facts = append(facts, profiles)
		i.Users = append(i.Users, people...)
	}
	slices.SortFunc(i.Users, uuid.UUID.Compare)
	i.Users = slices.Compact(i.Users)
	i.Stamp = projectStamp(facts, i)
	check.Impact = i
	return check, nil
}
