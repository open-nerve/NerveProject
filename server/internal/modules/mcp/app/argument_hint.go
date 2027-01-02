package app

import "github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"

// ArgumentHint is for a rejected tools/call. Only explain combinations of
// fields visible on a single advertised branch. Never include the submitted
// values, candidate names, identifiers or reasons a target was filtered out.
func (q Query) ArgumentHint() string {
	for _, tool := range q.Catalog {
		if tool.Name != q.Tool {
			continue
		}
		// A selector can be one of two different authorized branches.
		provided := func(name string) bool { return hasInput(tool, name) && q.Args[name] != nil }
		switch q.Tool {
		case "get_operation":
			if provided("operation_ref") && (provided("request_key") || provided("tool")) {
				return q.Text("查询方式二选一。只传 operation_ref，或同时传原 tool 和 request_key。", "Send only operation_ref, or send both the original tool and request_key.")
			}
		case "split_issue":
			if provided("new_children") && provided("existing_children") {
				return q.Text("new_children 与 existing_children 二选一，不能混用。", "Choose either new_children or existing_children. Do not combine them.")
			}
		case "find_issues":
			if provided("query") && provided("filters") {
				return q.Text("query 搜索与 filters 列表查询不能同时使用。", "Choose either query for search or filters for a list.")
			}
		}
		if provided("request_key") && !domain.ValidRequestKey(arg(q.Args, "request_key")) {
			return q.cardText(hints["request_key"])
		}
		for _, b := range tool.Branches {
			seen := func(key string) bool {
				_, present := q.Args[key]
				return present && b.Input[key].Kind != ""
			}
			switch {
			case seen("filters"):
				if filters, ok := q.Args["filters"].(object); ok {
					if len(filters) == 0 {
						return q.Text("filters 至少需要一个筛选条件。请先确认用户要查的范围。", "Provide at least one condition in filters. Confirm the intended scope with the user first.")
					}
					if b.Input["filters"].Fields["open"].Kind != "" && filters["open"] == false {
						return q.Text("filters.open 只接受 true。不限状态时省略该字段。", "filters.open accepts only true. Omit it to include all states.")
					}
				}
			case seen("changes"):
				changes, ok := q.Args["changes"].(object)
				if !ok || len(changes) == 0 {
					return q.Text("changes 只填写要修改的字段，至少需要一项。", "Include at least one field in changes. Supply only fields to modify.")
				}
				f := b.Input["changes"].Fields
				for _, pair := range [][2]string{{"due", "due_shift_days"}, {"description_append", "description_replace"}} {
					x, y := pair[0], pair[1]
					if f[x].Kind != "" && f[y].Kind != "" && changes[x] != nil && changes[y] != nil {
						return q.Text("changes 中的 "+x+" 和 "+y+" 只能选一个。", "In changes, choose either "+x+" or "+y+".")
					}
				}
			case seen("assignees") && seen("unassigned"):
				return q.Text("assignees 与 unassigned 不能同时提供。", "Do not combine assignees and unassigned.")
			case seen("section_cursor") && seen("issue") && q.Tool == "get_issue":
				return q.sectionHint()
			case seen("cursor") && q.Tool == "find_issues":
				return q.Text("续页只传原查询的 cursor。失效后从第一页重新查询。", "To continue, send only the original cursor. If it expires, start again from the first page.")
			}
		}
		if hasInput(tool, "action") && q.Args["action"] == nil {
			return q.Text("请按当前工具列出的 action 选择一个动作，并提供该动作所需字段。", "Choose an action listed for this tool and provide the fields required for that action.")
		}
		break
	}
	return ""
}
