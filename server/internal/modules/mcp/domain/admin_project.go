package domain

func (b *Branch) projectAdminFields() {
	group := []string{"backlog", "unstarted", "started", "completed", "cancelled"}
	switch b.Right {
	case "J.create":
		constrain(b.Input, "visibility", "private", "public")
		lead := b.Input["lead"]
		lead.Requires = []string{"J.directory", "J.directory:query", "J.directory:purpose"}
		b.Input["lead"] = lead
		f := b.Input["setup"].Fields
		constrain(f["states"].Fields, "group", group...)
		issue := f["issues"]
		issue.Requires = append(issue.Requires, "R.issue", "R.issue:issue")
		delete(issue.Fields, "cycle")
		delete(issue.Fields, "modules")
		issueFieldRights(issue.Fields, false)
		a := issue.Fields["assignees"]
		// This plan can only assign its new administrators. There is
		// no directory search on a project before it exists.
		a.Requires = []string{"W.create:assignees", "W.assign"}
		a.Options = []string{"me", "lead"}
		issue.Fields["assignees"] = a
		f["issues"] = issue
	case "J.update":
		f := b.Input["changes"].Fields
		constrain(f, "visibility", "private", "public")
		for _, name := range []string{"lead", "default_assignee"} {
			a := f[name]
			a.Requires = personRequirements("assign")
			f[name] = a
		}
		props := map[string]Argument{}
		for _, k := range []string{"cycle", "module", "intake", "views", "guest_view_all"} {
			props[k] = Argument{Kind: "boolean"}
		}
		f["features"] = Argument{Kind: "object", Fields: props}
	case "J.create_workflow", "J.update_workflow", "J.default", "J.delete_workflow":
		constrain(b.Input, "kind", "state", "label")
		if b.Right == "J.delete_workflow" {
			// Both the refusal to delete an occupied state and the number of
			// links detached from a label can disclose issue information.
			b.Requires = append(b.Requires, "R.issue", "R.issue:issue")
		}
		if b.Right == "J.create_workflow" || b.Right == "J.update_workflow" {
			b.Input["parent"] = Argument{Kind: "string", Requires: []string{"R.labels", "R.labels:project", "R.labels:include"}}
		}
		if b.Right == "J.default" {
			constrain(b.Input, "kind", "state")
		}
		if _, ok := b.Input["group"]; ok {
			constrain(b.Input, "group", group...)
		}
	}
}

// Prune references whose producers are not consented on this target. A
// previously issued reference is a locator, never an independent grant.
func projectAdminDependencies(b *Branch, allowed Choices) bool {
	switch b.Right {
	case "J.create":
		if b.Input["visibility"].Kind != "enum" {
			return true
		}
		setup := b.Input["setup"].Fields
		issue := setup["issues"].Fields
		if setup["states"].Kind == "" {
			delete(issue, "state")
		}
		if setup["labels"].Kind == "" {
			delete(issue, "labels")
		}
		if a, ok := issue["assignees"]; ok && b.Input["lead"].Kind == "" {
			a.Options = []string{"me"}
			issue["assignees"] = a
		}
	case "J.create_workflow", "J.default", "J.delete_workflow", "J.update_workflow":
		kind := b.Input["kind"]
		if len(kind.Options) == 0 {
			return true
		}
		var options []string
		for _, k := range kind.Options {
			right := "R." + k + "s"
			if b.Right != "J.create_workflow" && !allowed.permits(right, right+":project", right+":include") {
				continue
			}
			if k == "state" && b.Right == "J.create_workflow" && b.Input["group"].Kind == "" {
				continue
			}
			if b.Right == "J.update_workflow" && b.Input["name"].Kind == "" && b.Input["color"].Kind == "" {
				if k == "label" && b.Input["parent"].Kind == "" || k == "state" && b.Input["group"].Kind == "" && b.Input["description"].Kind == "" {
					continue
				}
			}
			options = append(options, k)
		}
		if len(options) == 0 {
			return false
		}
		kind.Options = options
		b.Input["kind"] = kind
		if len(options) == 1 {
			if options[0] == "label" {
				delete(b.Input, "group")
				delete(b.Input, "description")
			} else {
				delete(b.Input, "parent")
			}
		}
	}
	return true
}
