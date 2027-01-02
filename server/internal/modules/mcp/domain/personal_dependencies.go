package domain

import (
	"slices"
	"strings"
)

// PlanInput always checks read access for the same kind. Editing an existing
// module link additionally depends on the detailed list that returns its ref.
func (b *Branch) planningFields() {
	switch b.Right {
	case "P.create_cycle", "P.update_cycle", "P.archive_cycle", "P.restore_cycle", "P.delete_cycle", "P.transfer":
		b.Requires = append(b.Requires, "R.cycle", "R.cycle:project", "R.cycle:kind")
	case "P.create_module", "P.update_module", "P.archive_module", "P.restore_module", "P.delete_module", "P.link", "P.edit_link", "P.delete_link":
		b.Requires = append(b.Requires, "R.module", "R.module:project", "R.module:kind")
	}
	switch b.Right {
	case "P.edit_link", "P.delete_link":
		b.Requires = append(b.Requires, "R.module:plan", "R.module:include")
	case "P.create_module", "P.update_module":
		fields := b.Input
		if b.Right == "P.update_module" {
			fields = b.Input["changes"].Fields
		}
		constrain(fields, "status", "backlog", "planned", "in-progress", "paused", "completed", "cancelled")
		for _, key := range []string{"lead", "members"} {
			a := fields[key]
			a.Requires = append(a.Requires, personRequirements("assign")...)
			if b.Right == "P.update_module" {
				a.Requires = append(a.Requires, "R.module:plan")
			}
			fields[key] = a
		}
	}
}

func readableFileHosts(allowed Choices) (issue, draft bool) {
	return allowed.permits("R.issue", "R.issue:issue"), allowed.permits("B.get", "B.get:draft")
}

// WritableFileHosts covers regular attachments. Comment uploads require the
// separate right to post the comment and bind the prepared attachment.
func (allowed Choices) WritableFileHosts() (issue, draft bool) {
	issue, draft = readableFileHosts(allowed)
	return issue && (allowed.permits("W.update", "W.update:issue") || allowed.permits("W.edit_intake", "W.edit_intake:issue")),
		draft && allowed.permits("B.update", "B.update:draft")
}

// Evaluate host prerequisites for each project before composing a directory.
// Re-projecting a branch during Bind must never add back an omitted purpose.
func personalDependencies(b *Branch, allowed Choices) bool {
	switch b.Right {
	case "R.list", "N.view_create":
		// Both branches require a nonempty filter. Without project, only
		// conditions accepted by the workspace list can be used.
		if b.Input["project"].Kind == "" {
			fields := b.Input["filters"].Fields
			delete(fields, "archived")
			delete(fields, "cycle")
			delete(fields, "modules")
			return len(fields) > 0
		}
	case "R.module":
		if a := b.Input["include"]; b.Input["plan"].Kind == "" && slices.Contains(a.Options, "links") {
			a.Options = slices.DeleteFunc(slices.Clone(a.Options), func(s string) bool { return s == "links" })
			b.Input["include"] = a
		}
	case "P.update_module":
		if b.Input["changes"].Fields["members"].Kind == "" {
			delete(b.Input, "revision")
		}
	case "R.run_view":
		// The container alone does not enable a list. Check that at least
		// one child can be used on this project before combining grants.
		if !allowed.permits("R.list", "R.list:filters") {
			return false
		}
		for _, key := range strings.Fields(issueListFields) {
			if !allowed["R.list:project"] && (key == "cycle" || key == "modules" || key == "archived") {
				continue
			}
			if allowed["R.list:filters."+key] {
				return true
			}
		}
		return false
	case "R.files":
		issue, draft := readableFileHosts(allowed)
		if !issue && !draft {
			return false
		}
		parent, list := b.Input["parent"]
		if !list {
			delete(b.Input, "cursor")
			return b.Input["file"].Kind != ""
		}
		if issue != draft {
			parent.Requires = []string{"R.issue", "R.issue:issue"}
			if draft {
				parent.Requires = []string{"B.get", "B.get:draft"}
			}
			b.Input["parent"] = parent
		}
	case "F.open", "F.copy":
		// A source can be read-only. A copy destination may be in a different project.
		issue, draft := readableFileHosts(allowed)
		return issue || draft
	case "F.delete":
		write, draft := allowed.WritableFileHosts()
		issue, _ := readableFileHosts(allowed)
		return write || draft || issue && (allowed.permits("D.edit", "D.edit:comment_ref") ||
			allowed.permits("D.add", "D.add:issue", "D.add:attachment_refs", "F.bind"))
	case "F.upload":
		// The original inventory records only field names. P5 adds the enum.
		if b.Input["purpose"].Kind != "enum" {
			return true
		}
		write, draft := allowed.WritableFileHosts()
		issue, _ := readableFileHosts(allowed)
		comment := issue && allowed.permits("D.add", "D.add:action", "D.add:issue", "D.add:text", "D.add:attachment_refs", "F.bind", "R.files", "R.files:include", "R.files:file")
		field := b.Input["purpose"]
		var opts []string
		for _, purpose := range field.Options {
			if (purpose == "draft" && draft) || (purpose == "comment" && comment) || ((purpose == "attachment" || purpose == "description") && (draft || write)) {
				opts = append(opts, purpose)
			}
		}
		field.Options = opts
		b.Input["purpose"] = field
		if (write || comment) != draft {
			parent := b.Input["parent"]
			parent.Requires = []string{"R.issue", "R.issue:issue"}
			if draft {
				parent.Requires = []string{"B.get", "B.get:draft", "B.update", "B.update:draft"}
			}
			b.Input["parent"] = parent
		}
		return len(opts) > 0
	}
	return true
}
