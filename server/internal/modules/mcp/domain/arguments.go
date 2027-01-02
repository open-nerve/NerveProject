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

const createFields = "title description? state? priority? assignees? unassigned? labels? start? due? cycle? modules?"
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
		return "timezone states labels issues"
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

// Each embedded command carries its own exact field grants. In particular
// setup.issues cannot supply another project, and new_children cannot
// supply a different parent or override the actor of a child command.
func embedded(spec, source string) map[string]Argument {
	out := fields(spec)
	for key, a := range out {
		a.Requires = []string{source + ":" + key}
		out[key] = a
	}
	return out
}

func setupField(key string, a Argument) Argument {
	switch key {
	case "timezone":
		a.Requires = []string{"J.update", "J.update:action", "J.update:project", "J.update:changes", "J.update:changes.timezone"}
	case "states", "labels":
		a.Requires = []string{"J.create_workflow", "J.create_workflow:action", "J.create_workflow:project", "J.create_workflow:kind"}
		spec := "name color?"
		if key == "states" {
			spec += " group description?"
		}
		a.Fields = embedded(spec, "J.create_workflow")
	case "issues":
		a.Requires = []string{"W.create", "W.create:project"}
		a.Fields = embedded(createFields, "W.create")
	}
	return a
}

func (b *Branch) describe(tool string) {
	for k, a := range b.Input {
		if spec := subfields(tool, k); spec != "" {
			a.Fields = fields(spec)
			for sub, value := range a.Fields {
				value.Required = false
				if k == "setup" {
					value = setupField(sub, value)
				}
				if b.Right == "W.batch" || k == "after_accept" {
					value.Requires = []string{"W.update:changes." + sub}
				}
				if sub == "display_properties" {
					value.Kind = "object"
					value.Fields = fields("assignee start_date due_date labels key priority state sub_issue_count link attachment_count created_on updated_on cycle modules")
					for k := range value.Fields {
						value.Fields[k] = Argument{Kind: "boolean"}
					}
				}
				if sub == "filters" {
					value.Fields = fields(filterFields)
					for name, f := range value.Fields {
						f.Required = false
						value.Fields[name] = f
					}
				}
				if strings.HasSuffix(sub, "_replace") {
					value.Needs = "X." + sub
					value.Requires = append(value.Requires, "W.update:revision")
					value.Expanded = true
				}
				if sub == "parent" || sub == "sort_order" {
					value.Expanded = true
				}
				a.Fields[sub] = value
			}
		}
		switch k {
		case "new_children":
			a.Fields = embedded(createFields, "W.create")
		case "after_accept":
			a.Requires = []string{"W.update:issue", "W.update:changes"}
		case "comment":
			a.Requires = []string{"D.add:action", "D.add:issue", "D.add:text"}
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
		if k == "include" && tool == "get_issue" {
			a.Kind = "enum"
			a.Options = []string{"versions"}
			if b.Right == "R.issue" {
				a.Options = []string{"summary", "description", "comments", "parent", "children", "relations", "links", "activities", "reactions"}
			}
		}
		b.Input[k] = a
	}
}
