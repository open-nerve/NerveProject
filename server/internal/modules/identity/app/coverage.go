package app

import (
	"slices"
	"strings"
	"uuid"
)

// Cascading deletion can remove edges into another project. Its visibility
// depends solely on the grant class, never on any particular edge or file.
// Only a caller entitled to the complete workspace directory is offered
// this action at consent. Verify every saved project again at consumption.
func restrictedLimits(w ConsentWorkspace, saved map[uuid.UUID]DelegatedProjectLimit, all bool) ([]DelegatedProjectLimit, []ConsentProject) {
	limits, view := effectiveLimits(w, saved)
	full := all && len(w.Projects) == len(limits)
	for _, p := range limits {
		full = full && !p.OwnOnly && slices.Contains(p.Rights, "R.issue") && slices.Contains(p.Rights, "R.issue:issue")
	}
	for i, p := range limits {
		if full && !p.OwnOnly {
			continue
		}
		rights := slices.DeleteFunc(slices.Clone(p.Rights), func(k string) bool {
			key, _, _ := strings.Cut(k, ":")
			key, _, _ = strings.Cut(key, "@")
			return key == "W.delete" || p.OwnOnly && key == "D.delete"
		})
		limits[i].Rights, view[i].Rights = rights, rights
	}
	return limits, view
}
