package domain

import (
	"slices"
	"strings"
)

const issueListFields = "assignee open state state_group priority assignees labels cycle modules created_by start due archived mention subscriber sub_issue"

// Released is deliberately opt-in, even for a new branch of a live tool.
// Keep the planning inventory immutable for migration and coverage checks.
func Released() Catalog { return AdminCatalog() }
func ReadCatalog() Catalog {
	var out Catalog
	for _, t := range Inventory() {
		var ready []Branch
		for _, b := range t.Branches {
			switch b.Right {
			case "C.context", "C.time", "C.projects", "R.assign", "R.mention", "R.member", "R.project", "R.features", "R.states", "R.labels",
				"R.issue", "R.versions", "R.search", "R.profile", "R.list", "R.mine", "R.overdue", "R.blocked":
				b.Released = true
			default:
				continue
			}
			switch b.Right {
			case "C.context":
				a := b.Input["issue"]
				a.Requires = []string{"R.issue", "R.issue:issue"}
				b.Input["issue"] = a
			case "R.issue", "R.versions":
				v := b.Input["include"]
				v.Kind = "values"
				v.Options = []string{"description", "parent", "children", "relations", "links", "activities", "comments", "reactions"}
				if b.Right == "R.versions" {
					v.Options = append(v.Options, "versions")
					b.Requires = []string{"R.issue", "R.issue:issue", "R.issue:include"}
					b.Input["comments_limit"] = Argument{Kind: "integer", Needs: "R.issue:comments_limit"}
				}
				b.Input["include"] = v
			case "R.states", "R.labels":
				b.Input["cursor"] = Argument{Kind: "string"}
			case "R.search":
				b.Input = fields("query project? source? purpose? start? end? limit?")
				a := b.Input["source"]
				a.Requires = []string{"R.issue", "R.issue:issue", "R.search:purpose"}
				b.Input["source"] = a
				b.Input["purpose"] = Argument{Kind: "enum", Requires: []string{"R.issue", "R.issue:issue", "R.search:source"}, Options: []string{"parent", "sub_issue", "relation"}}
				b.Input["limit"] = Argument{Kind: "integer"}
			case "R.list", "R.profile":
				b.Input = fields("filters project? cursor? limit?")
				b.Input["limit"] = Argument{Kind: "integer"}
				f := Argument{Kind: "object", Required: b.Right == "R.list",
					Fields: fields(issueListFields)}
				if b.Right == "R.profile" {
					f.Fields = fields("open state_group priority labels start due sub_issue")
				}
				for k, a := range f.Fields {
					a.Required = false
					switch k {
					case "state", "state_group", "priority", "cycle", "created_by", "start", "due", "mention", "subscriber":
						a.Kind = "values"
					case "sub_issue":
						a.Kind = "boolean"
					}
					f.Fields[k] = a
				}
				if b.Right == "R.profile" {
					p := fields("person relation")
					p["relation"] = Argument{Kind: "enum", Required: true, Options: []string{"assigned", "created", "subscribed"}}
					b.Input["profile"] = Argument{Kind: "object", Required: true, Fields: p}
				}
				b.Input["filters"] = f
			case "R.mine", "R.overdue", "R.blocked":
				delete(b.Input, "include")
			}
			ready = append(ready, b)
		}
		if len(ready) > 0 {
			t.Branches = ready
			out = append(out, t)
		}
	}
	slices.SortFunc(out, func(a, b Tool) int { return strings.Compare(a.Name, b.Name) })
	return out
}
