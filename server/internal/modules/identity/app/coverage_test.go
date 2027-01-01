package app

import (
	"slices"
	"testing"
	"uuid"
)

func TestCascadingRightsRequireCompleteGrant(t *testing.T) {
	a, b := uuid.NewV7(), uuid.NewV7()
	w := ConsentWorkspace{Projects: []ConsentProject{}}
	saved := map[uuid.UUID]DelegatedProjectLimit{}

	for _, id := range []uuid.UUID{a, b} {
		keys := []string{"R.issue", "R.issue:issue", "W.delete", "W.delete:issue", "D.delete"}
		w.Projects = append(w.Projects, ConsentProject{ID: id, Rights: keys, Epoch: 1})
		saved[id] = DelegatedProjectLimit{ProjectID: id, Rights: keys, MembershipEpoch: 1}
	}
	check := func(all, want bool) {
		t.Helper()
		grants, view := restrictedLimits(w, saved, all)
		if slices.Contains(grants[0].Rights, "W.delete") != want || slices.Contains(view[0].Rights, "W.delete:issue") != want {
			t.Fatal("incomplete disclosure")
		}
	}
	check(true, true)
	check(false, false)
	w.Projects[1].OwnOnly = true
	check(true, false)
	w.Projects[1].OwnOnly = false
	delete(saved, b)
	check(true, false)
}
