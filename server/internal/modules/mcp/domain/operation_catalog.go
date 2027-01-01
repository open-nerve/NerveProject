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
			bs = append(bs, b)
		}
		t.Branches = bs
		result = append(result, t)
	}
	slices.SortFunc(result, func(a, b Tool) int { return strings.Compare(a.Name, b.Name) })
	return result
}
