package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strconv"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func PlanningStamp(v any) string {
	data, err := json.Marshal(v)
	if err != nil {
		return ""
	}
	return digestBytes(data)
}

type savedPosition struct {
	Stamp, After string
	Offset       int
}

func (q Query) ChoicePage(items []object, scope any) Answer {
	hash := PlanningStamp([]any{q.Right, scope})
	offset := 0
	if raw, ok := q.Args["cursor"].(string); ok {
		var pos savedPosition
		if !q.Resume("navigation", raw, &pos) || pos.Stamp != hash || pos.Offset < 1 || pos.Offset >= len(items) {
			return Invalid("invalid_cursor", "条件、内容或权限已变，请重新读取首页。")
		}
		offset = pos.Offset
	}
	for n := min(8, len(items)-offset); n >= 0; n-- {
		part := items[offset : offset+n]
		a := Success(fmt.Sprintf("可见 %d 项，本页 %d 项。", len(items), len(part)), object{"total": len(items), "items": part})
		if offset+n < len(items) {
			if n == 0 {
				break
			}
			args := maps.Clone(q.Args)
			args["cursor"] = q.Cursor("navigation", savedPosition{Stamp: hash, Offset: offset + n})
			if _, ok := q.Match(q.Tool, args); ok {
				a.Data["cursor"] = args["cursor"]
				a.Next = &Next{Tool: q.Tool, Arguments: args}
			} else {
				a.Truncated = true
			}
		}
		if _, _, err := q.Render(a, 4096); err == nil {
			return a
		}
	}
	return Invalid("result_too_large", "列表内容过长，请在页面打开。")
}

// SavedFilters reuses the P3 issue-query grammar, converting wire values to
// the native persistent lists. Never silently omit an unsupported condition.
func (q Query) SavedFilters(project uuid.UUID, fields object) (map[string][]string, bool) {
	req := FindRequest{Project: project, Raw: map[string][]string{}}
	if !q.filters(&req, fields) || fields["archived"] != nil || fields["completed"] != nil {
		return nil, false
	}
	for k, values := range req.Raw {
		if k != "start_date" && k != "target_date" {
			req.Raw[k] = strings.Split(values[0], ",")
		}
	}
	return req.Raw, true
}
func (q Query) CheckSavedFilters(ctx context.Context, d PeoplePort, project uuid.UUID, filters map[string][]string) error {
	projects := q.Projects
	if project != uuid.Nil() {
		projects = slices.DeleteFunc(slices.Clone(projects), func(p Project) bool { return p.ID != project })
	}
	if len(projects) == 0 {
		return shared.ErrNotVisible
	}
	for field, values := range filters {
		for _, v := range values {
			if v == "" || strings.Contains(v, ",") {
				return shared.ErrNotVisible
			}
			switch field {
			case "start_date", "target_date", "state_group", "priority":
				continue
			}
			if v == "none" || v == "me" && slices.Contains([]string{"created_by_id", "mention_id", "subscriber_id", "assignee_id"}, field) {
				continue
			}
			id, err := uuid.Parse(v)
			if err != nil {
				return shared.ErrNotVisible
			}
			ok := false
			for _, p := range projects {
				switch field {
				case "project_id":
					ok = id == p.ID
				case "state_id", "label_id", "module_id", "cycle_id":
					section := strings.TrimSuffix(field, "_id") + "s"
					required := map[string]string{"states": "R.states", "labels": "R.labels", "modules": "R.module", "cycles": "R.cycle"}[section]
					if !p.Keys[required] {
						continue
					}
					words, err := d.Dictionary(ctx, p.ID, section)
					if err != nil {
						return err
					}
					ok = slices.ContainsFunc(words, func(x ProjectTerm) bool { return x.ID == id })
				case "created_by_id", "mention_id", "subscriber_id", "assignee_id":
					purpose := "assign"
					if field == "mention_id" {
						purpose = "mention"
					}
					if !p.Keys["R."+purpose] {
						continue
					}
					ms, err := d.Members(ctx, p.ID, purpose)
					if err != nil {
						return err
					}
					ok = slices.ContainsFunc(ms, func(x PersonMember) bool { return x.Account == id })
				default:
					return shared.ErrNotVisible
				}
				if ok {
					break
				}
			}
			if !ok {
				return shared.ErrNotVisible
			}
		}
	}
	return nil
}
func (q Query) RunView(ctx context.Context, f Finder, d PeoplePort, project uuid.UUID, filters map[string][]string, display shared.ListDisplayFilters, revision string) (Answer, error) {
	q.Projects = q.Allowed("R.list")
	if err := q.CheckSavedFilters(ctx, d, project, filters); err != nil {
		if !errors.Is(err, shared.ErrNotVisible) {
			return Answer{}, err
		}
		return Invalid("stale_filter", "保存视图的条件已失效或不在连接范围，请先由所有者检查。"), nil
	}
	// The saved list can hide sub-issues. Dropping this option would widen it.
	req := FindRequest{Project: project, Right: "R.list", Size: 10, Raw: map[string][]string{
		"sub_issue": {strconv.FormatBool(display.SubIssue)}, "order_by": {display.OrderBy},
	}}
	for k, values := range filters {
		if len(values) == 0 {
			continue
		}
		if k == "start_date" || k == "target_date" {
			req.Raw[k] = slices.Clone(values)
		} else {
			req.Raw[k] = []string{strings.Join(values, ",")}
		}
	}
	if raw, ok := q.Args["cursor"].(string); ok {
		var pos savedPosition
		if !q.Resume("saved-view", raw, &pos) || pos.Stamp != revision || pos.After == "" {
			return Invalid("invalid_cursor", "保存视图或权限已变化，请重新读取首页。"), nil
		}
		req.Raw["cursor"] = []string{pos.After}
	}
	ctx = q.Scoped(ctx, "R.list")
	for req.Size > 0 {
		req.Raw["limit"] = []string{strconv.Itoa(req.Size)}
		page, err := f.FindPage(ctx, req)
		if err != nil {
			var problem *shared.Error
			if !errors.As(err, &problem) {
				return Answer{}, err
			}
			return Invalid("stale_filter", "保存视图的条件已失效或不在授权范围，请先检查。"), nil
		}
		next := page.After
		page.After = ""
		a := q.pageAnswer(req, page)
		if a.Status != "ok" {
			return a, nil
		}
		a.Next = nil
		if next != "" {
			args := maps.Clone(q.Args)
			args["cursor"] = q.Cursor("saved-view", savedPosition{Stamp: revision, After: next})
			if _, ok := q.Match(q.Tool, args); ok {
				a.Next = &Next{Tool: q.Tool, Arguments: args}
				a.Data["cursor"] = args["cursor"]
			} else {
				a.Truncated = true
			}
		}
		if _, _, err := q.Render(a, 4096); err == nil {
			return a, nil
		}
		req.Size /= 2
	}
	return Invalid("result_too_large", "请在页面打开完整视图。"), nil
}
