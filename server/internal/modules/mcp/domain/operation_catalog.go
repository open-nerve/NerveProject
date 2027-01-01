package domain

import (
	"slices"
	"strings"
)

// IssueCatalog is the release candidate. A definition does not activate a
// tool until every route, including approval and resumption, is registered.
func IssueCatalog() Catalog {
	result := ReadCatalog()
	for _, t := range Inventory() {
		if t.Phase != 4 {
			continue
		}
		var bs []Branch
		for _, b := range t.Branches {
			if strings.HasPrefix(b.Right, "P.") {
				continue
			}
			b.Released = true
			if b.Confirmation != Read && b.Right != "C.resume" {
				b.Requires = append(b.Requires, "C.receipt", "C.receipt:operation_ref", "C.resume", "C.resume:operation_ref", "R.issue", "R.issue:issue")
			}
			for _, effect := range b.Effects {
				if strings.HasPrefix(effect, "X.") && effect != "X.file" {
					b.Requires = append(b.Requires, effect)
				}
			}
			switch b.Right {
			case "W.create":
				v := b.Input["assignees"]
				v.Needs = "W.assign"
				b.Input["assignees"] = v
			case "W.children":
				item := b.Input["new_children"]
				ref := item.Fields["assignees"]
				ref.Needs = "W.assign"
				item.Fields["assignees"] = ref
			case "W.update", "W.batch":
				f := b.Input["changes"]
				for _, name := range []string{"assignees_add", "assignees_remove", "assignees_replace"} {
					a, found := f.Fields[name]
					if !found {
						continue
					}
					a.Requires = append(a.Requires, "W.assign")
					f.Fields[name] = a
				}
			case "D.add":
				delete(b.Input, "attachment_refs")
				v := b.Input["mentions"]
				v.Needs = "D.mention"
				b.Input["mentions"] = v
			case "W.relate":
				b.Input["relation"] = Argument{Kind: "enum", Required: true, Options: []string{"blocking", "blocked_by", "duplicate", "relates_to"}}
			}
			switch b.Right {
			case "W.children", "W.attach_children":
				b.Requires = append(b.Requires, "W.parent")
			case "D.add":
				a := b.Input["mentions"]
				a.Requires = append(a.Requires, personRequirements("mention")...)
				b.Input["mentions"] = a
			}
			if strings.HasPrefix(b.Right, "W.") {
				switch b.Right {
				case "W.create":
					issueFieldRights(b.Input, false)
				case "W.children":
					issueFieldRights(b.Input["new_children"].Fields, false)
				case "W.update", "W.batch":
					issueFieldRights(b.Input["changes"].Fields, true)
				}
			}
			bs = append(bs, b)
		}
		t.Branches = bs
		result = append(result, t)
	}
	slices.SortFunc(result, func(a, b Tool) int { return strings.Compare(a.Name, b.Name) })
	return result
}

func personRequirements(purpose string) []string {
	right := "R." + purpose
	return []string{right, right + ":project", right + ":purpose", right + ":query"}
}

// A new write field must not appear under a previously consented parent.
// Keep individual input keys as well as the explicit UI choice for the group.
func issueFieldRights(fields map[string]Argument, patch bool) {
	for k, a := range fields {
		name, _, _ := strings.Cut(k, "_")
		var group string
		switch name {
		case "title":
			if patch {
				group = "W.title"
			}
		case "state":
			group = "W.state"
		case "priority":
			group = "W.priority"
		case "labels":
			group = "W.labels"
		case "parent":
			group = "W.parent"
		case "description":
			group = "W.description"
		case "start", "due", "cycle", "modules", "sort":
			group = "W.schedule"
		case "assignees":
			a.Requires = append(a.Requires, personRequirements("assign")...)
		}
		if group != "" {
			a.Requires = append(a.Requires, group)
		}
		fields[k] = a
	}
}

func narrowClear(b *Branch) {
	if !b.Released {
		return
	}
	switch b.Right {
	case "W.update", "W.batch":
		projectClear(b.Input["changes"].Fields)
	case "T.accept":
		fields := b.Input["after_accept"].Fields
		projectClear(fields)
		if len(fields) == 0 {
			delete(b.Input, "after_accept")
			delete(b.Input, "revision")
		}
	}
}

func clearField(name string) string {
	switch name {
	case "labels", "modules", "assignees":
		return name + "_replace"
	case "start", "due", "cycle", "parent":
		return name
	}
	return ""
}

func projectClear(fields map[string]Argument) {
	clear, ok := fields["clear"]
	if !ok {
		return
	}
	clear.Options = nil
	for _, key := range []string{"start", "due", "cycle", "parent", "labels", "modules", "assignees"} {
		if fields[clearField(key)].Kind != "" {
			clear.Options = append(clear.Options, key)
		}
	}
	if len(clear.Options) == 0 {
		delete(fields, "clear")
	} else {
		fields["clear"] = clear
	}
}
