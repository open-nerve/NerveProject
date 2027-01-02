package domain

import (
	"slices"
	"strings"
)

// PersonalCatalog projects the reviewed P5 inventory. Previously released
// tools keep their stored field keys. Newly introduced host effects and
// attachment fields require additional, explicit consent.
func PersonalCatalog() Catalog {
	out := IssueCatalog()
	for _, t := range Inventory() {
		var additions []Branch
		for _, b := range t.Branches {
			switch {
			case b.Right == "D.add":
				for _, old := range out {
					for i, x := range old.Branches {
						if x.Right == "D.add" {
							a := b.Input["attachment_refs"]
							a.Requires = []string{"F.upload", "F.upload:parent", "F.upload:purpose", "F.upload:name", "F.upload:size", "F.upload:media_type", "R.files", "R.files:include", "R.files:file"}
							old.Branches[i].Input["attachment_refs"] = a
						}
					}
				}
				continue
			case t.Phase == 5 || b.Right == "R.brief_cycle" || strings.HasPrefix(b.Right, "P.") && t.Name == "manage_web_links":
			default:
				continue
			}
			b.Released = true
			if b.Confirmation != Read {
				b.Requires = append(b.Requires, "C.receipt", "C.receipt:operation_ref", "C.resume", "C.resume:operation_ref")
			}
			for _, effect := range b.Effects {
				if strings.HasPrefix(effect, "X.") && (effect != "X.file" || b.Right == "F.delete") {
					b.Requires = append(b.Requires, effect)
				}
			}
			b.personalFields()
			additions = append(additions, b)
		}
		if len(additions) == 0 {
			continue
		}
		i := slices.IndexFunc(out, func(x Tool) bool { return x.Name == t.Name })
		if i >= 0 {
			out[i].Branches = append(out[i].Branches, additions...)
		} else {
			t.Branches = additions
			out = append(out, t)
		}
	}
	for i, t := range out {
		if t.Name != "get_project" {
			continue
		}
		for _, kind := range []string{"cycle", "module"} {
			input := fields("project include cursor?")
			constrain(input, "include", kind+"s")
			out[i].Branches = append(out[i].Branches, Branch{Name: kind + "s", Right: "R." + kind + "_names", Released: true, Native: []string{kind + ".read"},
				Requires: []string{"R." + kind, "R." + kind + ":project", "R." + kind + ":kind"}, Confirmation: Read, Effects: []string{"visible"}, Input: input})
		}
	}
	slices.SortFunc(out, func(a, b Tool) int { return strings.Compare(a.Name, b.Name) })
	return out
}

func optionalObject(spec string) map[string]Argument {
	result := fields(spec)
	for k, a := range result {
		a.Required = false
		result[k] = a
	}
	return result
}

func constrain(m map[string]Argument, k string, values ...string) {
	a := m[k]
	a.Kind = "enum"
	a.Options = values
	m[k] = a
}

func (b *Branch) personalFields() {
	b.planningFields()
	switch b.Right {
	case "W.submit", "W.edit_intake", "W.delete_intake", "T.accept", "T.decline", "T.duplicate", "T.snooze", "T.unsnooze", "B.publish":
		b.Requires = append(b.Requires, "R.issue", "R.issue:issue")
	}
	changes := b.Input["changes"]
	switch b.Right {
	case "W.submit", "W.edit_intake":
		dest := b.Input
		if b.Right == "W.submit" {
			dest["unassigned"] = Argument{Kind: "boolean"}
		} else {
			changes.Fields = optionalObject("title description_append priority assignees_add assignees_remove labels_add labels_remove due clear")
			dest = changes.Fields
			b.Input["changes"] = changes
		}
		issueFieldRights(dest, b.Right == "W.edit_intake")
		for _, k := range []string{"assignees", "assignees_add", "assignees_remove"} {
			if a, ok := dest[k]; ok {
				a.Needs = "W.assign"
				dest[k] = a
			}
		}
		if a, ok := dest["clear"]; ok {
			a.Options = []string{"due"}
			a.Needs = "W.schedule"
			a.Requires = append(a.Requires, "W.edit_intake:changes.due")
			dest["clear"] = a
		}
	case "T.accept":
		f := b.Input["after_accept"]
		issueFieldRights(f.Fields, true)
		for k, a := range f.Fields {
			if strings.HasPrefix(k, "assignees") {
				a.Requires = append(a.Requires, "W.assign")
			}
			if strings.HasSuffix(k, "_replace") {
				a.Requires = append(a.Requires, "T.accept:revision")
			}
			f.Fields[k] = a
		}
		b.Input["after_accept"] = f
		b.Input["revision"] = Argument{Kind: "string", Needs: "W.update:revision", Requires: []string{"W.update", "T.accept:after_accept"}}
	case "B.create", "B.update":
		dest := changes.Fields
		if b.Right == "B.create" {
			dest = b.Input["fields"].Fields
		}
		issueFieldRights(dest, true)
		if parent, ok := dest["parent"]; ok {
			parent.Requires = append(parent.Requires, "R.issue", "R.issue:issue")
			dest["parent"] = parent
		}
		a := dest["assignees"]
		a.Needs = "W.assign"
		dest["assignees"] = a
	case "N.view_create", "N.view_update":
		fields := b.Input
		if b.Right == "N.view_update" {
			fields = changes.Fields
		}
		// The persistent list does not support these transient conditions.
		delete(fields["filters"].Fields, "completed")
		delete(fields["filters"].Fields, "archived")
	case "R.module", "R.cycle":
		b.Input["cursor"] = Argument{Kind: "string"}
		if b.Right == "R.module" {
			constrain(b.Input, "include", "progress", "links", "all")
		} else {
			constrain(b.Input, "include", "progress", "all")
		}
	case "R.brief_cycle":
		b.Requires = append(b.Requires, "R.cycle", "R.cycle:project", "R.cycle:kind", "R.cycle:plan")
		delete(b.Input, "include")
		delete(b.Input, "period")
	case "P.update_module":
		b.Input["revision"] = Argument{Kind: "string"}
		a := changes.Fields["members"]
		a.Needs = "X.module"
		a.AllowEmpty = true
		a.Requires = append(a.Requires, "P.update_module:revision")
		changes.Fields["members"] = a
	case "N.favorite_add", "N.folder", "N.move":
		if a, ok := b.Input["position"]; ok {
			a.Kind = "integer"
			b.Input["position"] = a
		}
	case "N.inbox", "N.mark_all":
		constrain(b.Input, "kind", "other", "all", "mentions", "both")
		if b.Right == "N.mark_all" {
			b.Input["archived"] = Argument{Kind: "boolean"}
			b.Input["snoozed"] = Argument{Kind: "boolean"}
		}
	case "N.set_preferences":
		f := changes.Fields
		f["navigation_control_preference"] = Argument{Kind: "enum", Options: []string{"ACCORDION", "TABBED"}}
		f["navigation_project_limit"] = Argument{Kind: "integer"}
		f["replace"] = Argument{Kind: "boolean", Needs: "X.preferences"}
		filters := optionalObject("layout group_by sub_group_by order_by")
		filters["sub_issue"] = Argument{Kind: "boolean"}
		filters["show_empty_groups"] = Argument{Kind: "boolean"}
		f["display_filters"] = Argument{Kind: "object", Fields: filters}
	case "R.files":
		b.Input["cursor"] = Argument{Kind: "string"}
	case "F.open", "F.copy", "F.delete":
		b.Requires = append(b.Requires, "R.files", "R.files:include", "R.files:file")
	case "F.upload":
		constrain(b.Input, "purpose", "attachment", "comment", "draft", "description")
	}
}
