package app

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"uuid"
)

type ProjectSettings struct {
	Name, Identifier, Timezone                                     string
	Lead, DefaultAssignee                                          uuid.UUID
	Member, Cycles, Modules, Views, Intake, GuestViewAll, Archived bool
	ArchiveIn                                                      int
}

type ProjectTerm struct {
	ID, Parent         uuid.UUID
	Name, Group, Color string
	Default            bool
}

func inspectProject(ctx context.Context, q Query, port PeoplePort, p Project) (Answer, error) {
	include, _ := q.Args["include"].(string)
	if _, given := q.Args["include"]; !given {
		include = "settings"
	}
	right := map[string]string{"settings": "R.project", "features": "R.features", "states": "R.states", "labels": "R.labels", "cycles": "R.cycle_names", "modules": "R.module_names"}[include]
	if right == "" || right != q.Right {
		return Missing(), nil
	}
	if include == "cycles" || include == "modules" {
		settings, err := port.Settings(ctx, p.ID)
		if err != nil {
			return Answer{}, err
		}
		if !settings.Member || settings.Archived || include == "cycles" && !settings.Cycles || include == "modules" && !settings.Modules {
			return Missing(), nil
		}
		return projectDictionary(ctx, q, port, p, include)
	}
	if include == "states" || include == "labels" {
		return projectDictionary(ctx, q, port, p, include)
	}
	if _, given := q.Args["cursor"]; given {
		return Invalid("invalid_cursor", "请按原词典的项目和分区继续读取。"), nil
	}
	s, err := port.Settings(ctx, p.ID)
	if err != nil {
		return Answer{}, err
	}
	if s.Identifier != p.Identifier {
		return Missing(), nil
	}
	data := map[string]any{"project": p.Identifier, "name": s.Name, "ref": q.Ref("project", p.ID, p.ID)}
	summary := fmt.Sprintf("%s · %q", p.Identifier, s.Name)
	if include == "features" {
		data["cycles"], data["modules"], data["views"], data["intake"], data["guest_view_all"] = s.Cycles, s.Modules, s.Views, s.Intake, s.GuestViewAll
		return Success(fmt.Sprintf("%s：周期 %t、模块 %t、视图 %t、收件箱 %t、访客可查看全部 %t。", summary, s.Cycles, s.Modules, s.Views, s.Intake, s.GuestViewAll), data), nil
	}
	data["timezone"], data["archived"] = s.Timezone, s.Archived
	if s.Member {
		data["archive_in_months"] = s.ArchiveIn
	}
	summary += fmt.Sprintf(" · %s，已归档 %t。", s.Timezone, s.Archived)
	// Project settings alone are never a member directory. The native read
	// already intersected these two accounts with active project memberships.
	if s.Member && p.Keys["R.member"] {
		var ids []uuid.UUID
		if s.Lead != uuid.Nil() {
			ids = append(ids, s.Lead)
		}
		if s.DefaultAssignee != uuid.Nil() && s.DefaultAssignee != s.Lead {
			ids = append(ids, s.DefaultAssignee)
		}
		if len(ids) > 0 {
			profiles, err := port.Names(q.Scoped(ctx, "R.member"), ids)
			if err != nil {
				return Answer{}, err
			}
			if lead := shortName(personName(profiles[s.Lead])); lead != "" {
				data["lead"] = lead
				summary += fmt.Sprintf("项目负责人 %q。", lead)
			}
			if assignee := shortName(personName(profiles[s.DefaultAssignee])); assignee != "" {
				data["default_assignee"] = assignee
				summary += fmt.Sprintf("默认指派给 %q。", assignee)
			}
		}
	}
	return Success(summary, data), nil
}

type termPosition struct {
	Project, Last uuid.UUID
}

func projectDictionary(ctx context.Context, q Query, port PeoplePort, p Project, include string) (Answer, error) {
	kind := strings.TrimSuffix(include, "s")
	pos := termPosition{Project: p.ID}
	bad := Invalid("invalid_cursor", "词典或权限已变更，请按原项目和分区重新读取。")
	if raw, given := q.Args["cursor"]; given {
		token, _ := raw.(string)
		if !q.Resume("dictionary/"+kind, token, &pos) || pos.Project != p.ID || pos.Last == uuid.Nil() {
			return bad, nil
		}
	}
	terms, err := port.Dictionary(ctx, p.ID, map[string]string{"states": "states", "labels": "labels", "cycles": "active_cycles", "modules": "active_modules"}[include])
	if err != nil {
		return Answer{}, err
	}
	start := 0
	parents := map[uuid.UUID]string{}
	for i, t := range terms {
		if t.ID == pos.Last {
			start = i + 1
		}
		if kind == "label" {
			parents[t.ID] = t.Name
		}
	}
	if pos.Last != uuid.Nil() && start == 0 {
		return bad, nil
	}
	items := make([]map[string]any, 0, 10)
	var labels []string
	size := 0
	for _, t := range terms[start:] {
		// Keep the exact name in data. State colors are free text and need
		// not be returned when unusually long or containing an address.
		item := map[string]any{"ref": q.Ref(kind, p.ID, t.ID), "name": t.Name}
		if len(t.Color) <= 32 && !strings.Contains(t.Color, "://") {
			item["color"] = t.Color
		}
		label := fmt.Sprintf("%q", shortName(t.Name))
		if kind == "state" {
			item["group"], item["default"] = t.Group, t.Default
			label += " (" + t.Group + ")"
			if t.Default {
				label += " 默认"
			}
		} else if parent, ok := parents[t.Parent]; ok {
			if brief := shortName(parent); brief != parent {
				item["parent_ref"] = q.Ref("label", p.ID, t.Parent)
			} else {
				item["parent"] = parent
				label = fmt.Sprintf("%q / ", parent) + label
			}
		}
		encoded, _ := json.Marshal(item)
		rendered, _ := json.Marshal(label)
		size += len(encoded) + len(rendered)
		if len(items) > 0 && size > 2800 {
			break
		}
		labels = append(labels, label)
		items = append(items, item)
		if len(items) == 10 {
			break
		}
	}
	end := start + len(items)
	summary := fmt.Sprintf("%s · %s 共 %d 项", p.Identifier, include, len(terms))
	if len(labels) > 0 {
		summary += fmt.Sprintf("，第 %d–%d 项：%s", start+1, end, strings.Join(labels, "、"))
	}
	answer := Success(summary+"。", map[string]any{"project": p.Identifier, include: items, "total": len(terms)})
	if end < len(terms) {
		answer.Truncated = true
		pos.Last = terms[end-1].ID
		answer.Next = &Next{Tool: q.Tool, Arguments: map[string]any{"project": p.Identifier, "include": include, "cursor": q.Cursor("dictionary/"+kind, pos)}}
		answer.Summary += "尚有后续，请按 next 读取。"
	}
	return answer, nil
}
