package domain

// Evaluate host prerequisites for each project before composing a directory.
// Re-projecting a branch during Bind must never add back an omitted purpose.
func personalDependencies(b *Branch, allowed Choices) bool {
	switch b.Right {
	case "R.run_view":
		return allowed.permits("R.list", "R.list:filters")
	case "F.upload":
		// The original inventory records only field names. P5 adds the enum.
		if b.Input["purpose"].Kind != "enum" {
			return true
		}
		issue := allowed.permits("R.issue", "R.issue:issue")
		write := issue && (allowed.permits("W.update", "W.update:issue") || allowed.permits("W.edit_intake", "W.edit_intake:issue"))
		comment := issue && allowed.permits("D.add", "D.add:issue", "D.add:attachment_refs", "F.bind")
		draft := allowed.permits("B.get", "B.get:draft", "B.update", "B.update:draft")
		field := b.Input["purpose"]
		var opts []string
		for _, purpose := range field.Options {
			if (purpose == "draft" && draft) || (purpose == "comment" && comment) || ((purpose == "attachment" || purpose == "description") && (draft || write)) {
				opts = append(opts, purpose)
			}
		}
		field.Options = opts
		b.Input["purpose"] = field
		return len(opts) > 0
	}
	return true
}
