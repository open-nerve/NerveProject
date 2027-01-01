package domain

import "strings"

// The inventory uses spaces between names, ? for optional, and @right for
// a field requiring an independent grant in addition to the field grant.
// Each route through a union has its own set of required arguments.
func fields(spec string) map[string]Argument {
	out := map[string]Argument{}
	for _, key := range strings.Fields(spec) {
		raw, extra, _ := strings.Cut(key, "@")
		name, optional := strings.CutSuffix(raw, "?")
		a := Argument{Kind: "string", Required: !optional, Needs: extra}
		switch name {
		case "open", "read", "snoozed", "archived", "unassigned", "preview", "explicit_all", "active":
			a.Kind = "boolean"
		case "size", "comments_limit", "due_shift_days", "sort_order":
			a.Kind = "integer"
		case "fields", "filters", "changes", "after_accept", "setup", "period":
			a.Kind = "object"
		case "assignees_add", "assignees_remove", "assignees_replace", "modules_add", "modules_remove", "modules_replace", "labels_add", "labels_remove", "labels_replace", "clear", "states":
			a.Kind = "array"
		case "assignees", "labels", "modules", "mentions", "issues", "targets", "attachment_refs", "existing_children", "new_children", "refs", "events", "addresses", "members":
			a.Kind = "array"
		case "organization_size":
			a.Kind = "enum"
			a.Options = []string{"Just myself", "2-10", "11-50", "51-200", "201-500", "500+"}
		case "on_error":
			a.Kind = "enum"
			a.Options = []string{"stop", "continue"}
		case "priority":
			a.Kind = "enum"
			a.Options = []string{"urgent", "high", "medium", "low", "none"}
		}
		if _, ok := out[name]; ok {
			panic("duplicate catalog argument " + name)
		}
		out[name] = a
	}
	return out
}

const patchFields = "state priority start due due_shift_days assignees_add assignees_remove labels_add labels_remove cycle modules_add modules_remove clear"
const issueFields = patchFields + " title parent sort_order description_append description_replace assignees_replace labels_replace modules_replace"
const filterFields = "assignee open state state_group priority assignees labels cycle modules created_by start due completed archived"
const draftFields = "title description project state priority start due assignees labels parent cycle modules"
const intakeFields = "title description priority assignees labels due"

func subfields(tool, key string) string {
	switch key {
	case "period":
		return "start end"
	case "fields":
		return draftFields
	case "after_accept":
		return issueFields
	case "setup":
		return "states labels issues"
	case "filters":
		return filterFields
	case "changes":
		switch tool {
		case "update_issue":
			return issueFields
		case "batch_update_issues":
			return patchFields
		case "edit_intake":
			return intakeFields
		case "manage_drafts":
			return draftFields
		case "manage_cycle":
			return "name description start end"
		case "manage_module":
			return "name description status start due lead members"
		case "save_view":
			return "name description filters"
		case "display_preferences":
			return "display_filters display_properties"
		case "manage_workspace":
			return "name slug organization_size logo"
		case "manage_project":
			return "name description identifier visibility lead default_assignee features timezone"
		}
	}
	return ""
}

func (b *Branch) describe(tool string) {
	for k, a := range b.Input {
		if spec := subfields(tool, k); spec != "" {
			a.Fields = fields(spec)
			for sub, value := range a.Fields {
				value.Required = false
				if sub == "display_properties" {
					value.Kind = "object"
					value.Fields = fields("assignee start_date due_date labels key priority state sub_issue_count link attachment_count created_on updated_on cycle modules")
					for k := range value.Fields {
						value.Fields[k] = Argument{Kind: "boolean"}
					}
				}
				if sub == "filters" {
					value.Fields = fields(filterFields)
				}
				if strings.HasSuffix(sub, "_replace") {
					value.Needs = "X." + sub
					value.Expanded = true
				}
				if sub == "parent" || sub == "sort_order" {
					value.Expanded = true
				}
				a.Fields[sub] = value
			}
		}
		if k == "attachment_refs" {
			a.Expanded = true
		}
		switch k {
		case "action", "decision", "purpose", "focus", "need", "kind", "include":
			if k == "purpose" && tool != "find_people" || k == "kind" && tool != "plan_overview" || k == "include" && tool != "get_project" && tool != "get_files" {
				break
			}
			kind := b.Name
			if tool == "manage_web_links" {
				_, kind, _ = strings.Cut(b.Name, "_")
			}
			if b.Right == "N.mark_all" {
				kind = "read"
			}
			a.Kind = "enum"
			a.Options = []string{kind}
		}
		b.Input[k] = a
	}
}
