package app

import (
	"encoding/json"
	"errors"
	"maps"
	"slices"
	"strings"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

type object = map[string]any

var hints = map[string]string{
	"project":        "项目键（如 WEB）或项目 ref。省略时只涵盖本连接获准的项目。",
	"issue":          "完整编号（如 WEB-42）、本站链接或本连接的 issue ref。不会模糊匹配。",
	"source":         "已知源工作项。查询关联候选时与 purpose 同时传。",
	"cursor":         "原样使用上一页的 cursor，不得更改原查询。",
	"section_cursor": "同一工作项和分区返回的下一页凭据，和 issue 一起传。",
	"query":          "非空标题片段、序号或完整编号。不搜正文。",
	"focus":          "mine 仅统计本人负责的未完成项。逾期按各项目当地日期，阻塞只统计可见的显式关系。",
	"purpose":        "选择用途。人员引用不能跨用途使用。",
	"filters":        "传一个或多个条件，字段之间取交集。查本人用 assignee=me。",
	"open":           "true 表示待办、未开始或进行中。",
	"profile":        "按成员主页查清单。传 person 和 relation，受成员页权限限制。",
	"assignee":       "指定 me 或已选择的人员引用。",
	"limit":          "条数，默认 10，最多 25。",
	"comments_limit": "最近留言条数，默认 2，范围 1 到 10。",
	"need":           "指定要查的连接信息，省略则只取当前范围。",
	"include":        "只指定一个要展开的分区。",
	"person":         "当前人用 me，其他人用可见的成员引用。",
	"period":         "限定日期窗口，起止均按项目当地日历。",
	"start":          "起始日期，格式 YYYY-MM-DD。", "end": "结束日期，格式 YYYY-MM-DD。",
	"due": "截止日期条件。", "priority": "优先级，例如 high。",
}

func schemaFor(tool string, fields map[string]domain.Argument) object {
	props := object{}
	var required []string
	for k, f := range fields {
		v := object{"type": f.Kind}
		switch f.Kind {
		case "enum":
			v = object{"type": "string", "enum": f.Options}
		case "object":
			v = schemaFor(tool, f.Fields)
			v["minProperties"] = 1
		case "integer":
			if k == "limit" || k == "comments_limit" {
				v["minimum"] = 1
				v["maximum"] = 25
				if k == "comments_limit" {
					v["maximum"] = 10
				}
			}
		case "values", "array":
			items := object{"type": "string", "minLength": 1}
			if len(f.Options) > 0 {
				items["enum"] = f.Options
			}
			if len(f.Fields) > 0 {
				items = schemaFor(tool, f.Fields)
			}
			v = object{"type": "array", "items": items, "minItems": 1, "uniqueItems": true}
			if f.Kind == "values" {
				v = object{"anyOf": []object{items, v}}
			}
		case "string":
			v["minLength"] = 1
		}
		hint := hints[k]
		if k == "include" && tool == "get_issue" {
			hint = "可指定一个或多个分区，默认取最近两条留言。"
		}
		if k == "query" && tool == "find_people" {
			hint = "按公开显示名匹配，自己用 me，歧义时请用户选择。"
		}
		if k == "cursor" && tool == "find_issues" {
			hint = "下一页只传 cursor。切换项目、条件或连接时重新查询。"
		}
		if hint == "" {
			hint = strings.ReplaceAll(k, "_", " ")
		}
		v["description"] = hint
		props[k] = v
		if f.Required {
			required = append(required, k)
		}
	}
	out := object{"type": "object", "additionalProperties": false, "properties": props}
	if len(required) > 0 {
		slices.Sort(required)
		out["required"] = required
	}
	return out
}

func continued(tool string, b domain.Branch) bool {
	return tool == "find_issues" && b.Input["cursor"].Kind != ""
}

func (q Query) Match(name string, args object) (domain.Branch, bool) {
	for _, t := range q.Catalog {
		if t.Name != name {
			continue
		}
		for _, b := range t.Branches {
			if continued(name, b) && args["cursor"] != nil {
				if raw, ok := args["cursor"].(string); ok && len(args) == 1 && raw != "" {
					return b, true
				}
				continue
			}
			if !b.ValidInput(args) {
				continue
			}
			return b, true
		}
	}
	return domain.Branch{}, false
}

func inputSchema(t domain.Tool) object {
	var cases []object
	all := map[string]domain.Argument{}
	var cursor bool
	for _, b := range t.Branches {
		fields := maps.Clone(b.Input)
		if continued(t.Name, b) {
			cursor = true
			delete(fields, "cursor")
		}
		v := schemaFor(t.Name, fields)
		if b.Right == "R.search" && fields["source"].Kind != "" {
			v["dependentRequired"] = map[string][]string{"source": {"purpose"}, "purpose": {"source"}}
		}
		cases = append(cases, v)
		for key, a := range b.Input {
			if _, ok := all[key]; ok && key == "filters" {
				continue
			}
			if old, ok := all[key]; ok && a.Kind == "enum" {
				a.Options = append(slices.Clone(old.Options), a.Options...)
			}
			all[key] = a
		}
	}
	if cursor {
		cases = append(cases, schemaFor(t.Name, map[string]domain.Argument{"cursor": {Required: true, Kind: "string"}}))
	}
	if len(cases) == 1 {
		return cases[0]
	}
	props := schemaFor(t.Name, all)["properties"]
	return object{"type": "object", "properties": props, "anyOf": cases, "additionalProperties": false}
}

func outputSchema() object {
	return object{"type": "object", "required": []string{"status", "summary", "truncated", "written"}, "properties": object{
		"status": object{"type": "string"}, "summary": object{"type": "string"}, "code": object{"type": "string"},
		"data": object{"type": "object"}, "written": object{"type": "boolean"}, "truncated": object{"type": "boolean"},
		"next": object{"type": "object", "required": []string{"tool", "arguments"}, "properties": object{"tool": object{"type": "string"}, "arguments": object{"type": "object"}}},
	}}
}

func example(b domain.Branch) object {
	a := object{}
	for k, v := range b.Input {
		if !v.Required {
			continue
		}
		switch k {
		case "issue":
			a[k] = "WEB-42"
		case "project":
			a[k] = "WEB"
		case "query":
			a[k] = "结算"
		case "filters":
			a[k] = object{"open": true, "assignee": "me"}
		case "profile":
			a[k] = object{"person": "me", "relation": "assigned"}
		default:
			if len(v.Options) > 0 {
				a[k] = v.Options[0]
			} else {
				return nil
			}
		}
	}
	if !b.ValidInput(a) {
		return nil
	}
	return a
}

// Cards uses a continuation in the same permission domain as the calls.
// Project metadata and rights changes invalidate earlier page boundaries.
func (q Query) Cards(cursor string, size int) ([]object, string, bool) {
	start := 0
	if size < 1 || cursor != "" && (!q.Resume("tools", cursor, &start) || start <= 0 || start >= len(q.Catalog)) {
		return nil, "", false
	}
	end := min(start+size, len(q.Catalog))
	page := []object{}
	for _, t := range q.Catalog[start:end] {
		schema := inputSchema(t)
		var examples []object
		read := true
		for _, b := range t.Branches {
			read = read && b.Confirmation == domain.Read
			if a := example(b); a != nil {
				examples = append(examples, a)
			}
		}
		if len(examples) > 0 {
			schema["examples"] = examples
		}
		page = append(page, object{"name": t.Name, "title": strings.Split(t.Hint, "。")[0], "description": q.Description(t), "inputSchema": schema, "outputSchema": outputSchema(),
			"annotations": object{"readOnlyHint": read, "destructiveHint": !read, "idempotentHint": read, "openWorldHint": false}})
	}
	next := ""
	if end < len(q.Catalog) {
		next = q.Cursor("tools", end)
	}
	return page, next, true
}

var ErrAnswerBudget = errors.New("answer exceeds the permitted size")

// Render uses one representation for text-only and structured clients.
func (q Query) Render(a Answer, limit int) (object, string, error) {
	if a.Next != nil {
		if _, ok := q.Match(a.Next.Tool, a.Next.Arguments); !ok {
			a.Next = nil
		}
	}
	encoded, err := json.Marshal(a)
	if err != nil {
		return nil, "", err
	}
	var out object
	if err = json.Unmarshal(encoded, &out); err != nil {
		return nil, "", err
	}
	encoded, err = json.Marshal(out)
	if err != nil {
		return nil, "", err
	}
	if len(encoded) > limit {
		return nil, "", ErrAnswerBudget
	}
	return out, string(encoded), nil
}
