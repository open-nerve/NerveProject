package app

import (
	"encoding/json"
	"math"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type DisplayPage struct {
	Kind, Slug        string
	Project, ID, User uuid.UUID
	Navigation        string
	Limit             int
	Filters           shared.ListDisplayFilters
	Properties        shared.ListDisplayProperties
}

func (p DisplayPage) Revision() string { b, _ := json.Marshal(p); return digestBytes(b) }
func (p DisplayPage) Answer(q Query) Answer {
	data := object{"kind": p.Kind, "revision": p.Revision()}
	if p.Kind == "workspace" {
		data["navigation_control_preference"], data["navigation_project_limit"] = p.Navigation, p.Limit
	} else {
		data["display_filters"], data["display_properties"] = p.Filters, p.Properties
	}
	return Success(q.Text("当前账户的显示设置。更新请带上 revision，只提交需要调整的字段。", "Display settings for this account. Include revision and only the fields to change when updating."), data)
}
func (q Query) DisplayTarget() (DisplayPage, bool) {
	page := DisplayPage{User: q.User, Slug: q.Slug}
	target := arg(q.Args, "target")
	if target == "workspace" {
		page.Kind, page.ID = "workspace", q.Workspace
		return page, q.CoversPersonal(q.Right)
	}
	if p, ok := q.Project(target, q.Right); ok {
		page.Kind, page.Project, page.ID = "project", p.ID, p.ID
		return page, true
	}
	for _, kind := range []string{"cycle", "module"} {
		if project, id, ok := q.Resolve(kind, target); ok && project != uuid.Nil() {
			page.Kind, page.Project, page.ID = kind, project, id
			return page, true
		}
	}
	return DisplayPage{}, false
}
func (p DisplayPage) Merge(q Query) (DisplayPage, bool, Answer) {
	if p.Revision() != arg(q.Args, "revision") {
		return p, false, Invalid("stale_revision", q.Text("该页面布局已经变更。请重新读取本人设置后再合并。", "This page layout changed. Read your settings again before merging."))
	}
	changes, _ := q.Args["changes"].(object)
	replace := changes["replace"] == true
	if replace {
		for _, project := range q.Projects {
			if (p.Project == uuid.Nil() || project.ID == p.Project) && !project.Keys["X.preferences"] {
				return p, false, q.Missing()
			}
		}
	}
	invalid := Invalid("invalid_display", q.Text(
		"工作区只能调整导航样式和项目显示数量，项目和规划页请用 display_filters 或 display_properties。",
		"For workspaces, only navigation style and project count can be changed. For project and planning pages, use display_filters "+
			"or display_properties.",
	))
	if len(changes) == 0 || len(changes) == 1 && changes["replace"] != nil {
		return p, false, invalid
	}
	if p.Kind == "workspace" {
		if changes["display_filters"] != nil || changes["display_properties"] != nil {
			return p, false, invalid
		}
		if replace && (changes["navigation_control_preference"] == nil || changes["navigation_project_limit"] == nil) {
			return p, false, invalid
		}
		if name, ok := changes["navigation_control_preference"].(string); ok {
			p.Navigation = name
		}
		if n, ok := changes["navigation_project_limit"].(float64); ok {
			if n < 0 || n > math.MaxInt32 || n != math.Trunc(n) {
				return p, false, invalid
			}
			p.Limit = int(n)
		}
	} else {
		if changes["navigation_control_preference"] != nil || changes["navigation_project_limit"] != nil {
			return p, false, invalid
		}
		if replace {
			p.Filters = shared.DefaultListDisplayFilters()
			p.Properties = shared.DefaultListDisplayProperties()
		}
		// Decoding onto a non-nil pointer mutates the pointee in place.
		// Keep the original grouping immutable for the precondition digest.
		if p.Filters.GroupBy != nil {
			v := *p.Filters.GroupBy
			p.Filters.GroupBy = &v
		}
		if p.Filters.SubGroupBy != nil {
			v := *p.Filters.SubGroupBy
			p.Filters.SubGroupBy = &v
		}
		for key, target := range map[string]any{"display_filters": &p.Filters, "display_properties": &p.Properties} {
			if changes[key] == nil {
				continue
			}
			raw, err := json.Marshal(changes[key])
			if err != nil || json.Unmarshal(raw, target) != nil {
				return p, false, invalid
			}
		}
	}
	return p, replace, Answer{}
}
