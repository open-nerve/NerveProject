package app

import (
	"slices"
	"strings"
	"time"
	"uuid"
)

// Coverage is computed from the active project intersection. A future
// read-only project is not authority for workspace-wide side effects.
func restrictedLimits(w ConsentWorkspace, saved map[uuid.UUID]DelegatedProjectLimit, all bool) ([]DelegatedProjectLimit, []ConsentProject) {
	limits, view := effectiveLimits(w, saved)
	complete := all && len(limits) > 0 && len(w.Projects) == len(limits)
	unrestricted := complete
	common := map[string]int{}
	for _, p := range limits {
		unrestricted = unrestricted && !p.OwnOnly
		for _, k := range p.Rights {
			if k == "R.issue" || k == "R.issue:issue" || strings.HasPrefix(k, "N.") {
				common[k]++
			}
		}
	}
	covers := func(k string) bool { return complete && common[k] == len(limits) }
	// Cascading issue deletion can remove edges into another project.
	cascade := unrestricted && covers("R.issue") && covers("R.issue:issue")
	for i, p := range limits {
		rights := slices.DeleteFunc(slices.Clone(p.Rights), func(k string) bool {
			key, _, _ := strings.Cut(k, ":")
			key, _, _ = strings.Cut(key, "@")
			switch key {
			case "W.delete", "W.delete_intake":
				return !cascade
			case "D.delete":
				return p.OwnOnly
			case "N.record":
				// The native trim can reach old visits invisible to an own-only reader.
				return !unrestricted || !covers(key) || !covers(k)
			case "N.mark_all", "N.folder", "N.rename":
				// Native mark-all checks ownership per row. Only filters authorized
				// on every project can be used in a whole-tab request.
				return !covers(key) || !covers(k)
			case "N.set_preferences":
				return strings.HasPrefix(k, key+":changes.navigation_") && (!covers(key) || !covers(k))
			case "N.favorite_add", "N.move":
				return k == key+":folder" && (!covers(key) || !covers(k))
			}
			// A project favorite is removable independently. Workspace folders
			// have a separate cascade guard in the actual target resolver.
			return false
		})
		limits[i].Rights, view[i].Rights = rights, rights
	}
	return limits, view
}

// The project read ceiling and the set whose side effects were approved
// are distinct. FutureRead can add R.* only. A later target must never
// restore the ability to delete, mark or administer across the workspace.
func (w *ConsentWorkspace) applyLimits(saved map[uuid.UUID]DelegatedProjectLimit, x Selection, created time.Time) []DelegatedProjectLimit {
	w.Complete = x.AllProjects
	w.Excluded = nil
	if x.AllProjects {
		for _, p := range w.Projects {
			l, ok := saved[p.ID]
			if !ok || l.MembershipEpoch != p.Epoch || x.FutureRead && p.CreatedAt.After(created) || len(intersect(p.Rights, l.Rights)) == 0 {
				w.Excluded = append(w.Excluded, p.ID)
				w.Complete = false
			}
		}
	}
	limits, projects := restrictedLimits(*w, saved, w.Complete)
	w.Projects = projects
	return limits
}
