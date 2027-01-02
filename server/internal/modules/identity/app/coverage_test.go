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

func TestPersonalCoverageKeepsLocalRights(t *testing.T) {
	t.Parallel()
	a, b := uuid.NewV7(), uuid.NewV7()
	keys := []string{"N.inbox", "N.record", "N.record:target", "N.remove", "X.favorite", "N.mark_all", "N.mark_all:archived", "N.mark_all:snoozed", "N.favorite_add", "N.favorite_add:folder", "N.move", "N.move:folder", "N.rename", "N.folder", "N.set_preferences", "N.set_preferences:changes.navigation_project_limit", "N.set_preferences:changes.display_filters.layout", "R.issue", "R.issue:issue"}
	w := ConsentWorkspace{Projects: []ConsentProject{{ID: a, Epoch: 1, Rights: keys}, {ID: b, Epoch: 1, Rights: keys}}}
	saved := map[uuid.UUID]DelegatedProjectLimit{a: {ProjectID: a, MembershipEpoch: 1, Rights: keys}, b: {ProjectID: b, MembershipEpoch: 1, Rights: keys}}
	check := func(all bool, absent ...string) {
		t.Helper()
		limits, visible := restrictedLimits(w, saved, all)
		if len(limits) == 0 || !slices.Equal(limits[0].Rights, visible[0].Rights) {
			t.Fatal("scope and summary diverged")
		}
		for _, k := range keys {
			if slices.Contains(limits[0].Rights, k) == slices.Contains(absent, k) {
				t.Fatal("wrong projected key", k)
			}
		}
	}
	local := []string{"N.record", "N.record:target", "N.mark_all", "N.mark_all:archived", "N.mark_all:snoozed", "N.favorite_add:folder", "N.move:folder", "N.rename", "N.folder", "N.set_preferences:changes.navigation_project_limit"}
	check(true)
	check(false, local...)
	w.Projects[1].OwnOnly = true
	check(true, "N.record", "N.record:target")
	w.Projects[1].OwnOnly = false
	w.Projects[1].Rights = slices.DeleteFunc(slices.Clone(keys), func(k string) bool { return k == "N.mark_all:archived" || k == "N.record" || k == "N.folder" })
	check(true, "N.record", "N.record:target", "N.mark_all:archived", "N.folder")
	w.Projects[1].Rights = keys
	saved[b] = DelegatedProjectLimit{ProjectID: b, MembershipEpoch: 1, Rights: []string{"R.issue", "R.issue:issue"}}
	check(true, local...)
	delete(saved, b)
	check(true, local...)
}
