package app

import (
	"slices"
	"testing"
	"time"
	"uuid"
)

func TestConsentScopeCeiling(t *testing.T) {
	for _, tc := range []struct {
		want    string
		allowed []string
		ok      bool
	}{
		{"", []string{"nerve.read"}, true},
		{"nerve.collaborate", []string{"nerve.read"}, false},
		{"nerve.read nerve.read", []string{"nerve.read"}, false},
		{"nerve.read unknown", []string{"nerve.read"}, false},
		{"nerve.read nerve.delegate", []string{"nerve.read", "nerve.delegate"}, true},
	} {
		got, ok := RequestScope(tc.want, tc.allowed)
		if ok != tc.ok || tc.want == "" && got != "nerve.read" {
			t.Error(tc, got, ok)
		}
	}
}

func TestConsentBindsSnapshotAndTarget(t *testing.T) {
	w, a, b := uuid.New(), uuid.New(), uuid.New()
	grants := []ConsentRight{{Key: "C.context"}, {Key: "R.issue"}, {Key: "W.update", Write: true}}
	read := []string{"C.context", "R.issue"}
	all := append(slices.Clone(read), "W.update")
	targets := []ConsentWorkspace{{ID: w, Epoch: 1, Rights: read, Projects: []ConsentProject{
		{ID: a, Epoch: 1, Rights: all}, {ID: b, Epoch: 2, OwnOnly: true, Rights: read},
	}}}
	v := ConsentView{Targets: targets, Rights: grants, Scope: "nerve.delegate", Multiple: true}
	v.Snapshot = v.fingerprint()
	c := ConsentChoice{WorkspaceID: w, AllProjects: true, Name: "test", Snapshot: v.Snapshot, Rights: all}
	g, ls, err := v.selectLimits(c)
	if err != nil || g.Epoch != 1 || len(ls) != 2 || slices.Contains(ls[1].Rights, "W.update") || !ls[1].OwnOnly {
		t.Fatal(g, ls, err)
	}
	for _, mutate := range []func(*ConsentChoice){
		func(c *ConsentChoice) { c.WorkspaceID = uuid.New() }, func(c *ConsentChoice) { c.Snapshot = "old" },
		func(c *ConsentChoice) { c.AllProjects = false; c.Projects = []uuid.UUID{uuid.New()} },
		func(c *ConsentChoice) { c.Rights = []string{"H.create"} },
		func(c *ConsentChoice) { c.AllProjects = false; c.FutureRead = true },
	} {
		bad := c
		mutate(&bad)
		if _, _, err := v.selectLimits(bad); err == nil {
			t.Fatal("bad consent", bad)
		}
	}
	targets[0].Projects[1].Epoch++
	if v.fingerprint() == c.Snapshot {
		t.Error("lost epoch")
	}
	targets[0].Projects[1].CreatedAt = time.Now()
}

func TestConsentFieldsCannotGrowWithTheCatalog(t *testing.T) {
	w, id := uuid.NewV7(), uuid.NewV7()
	rights := []string{"C.context", "R.list"}
	initial := []string{"C.context", "R.list", "R.list:filters", "R.list:filters.open"}
	view := ConsentView{Rights: []ConsentRight{{Key: "C.context"}, {Key: "R.list"}}, Targets: []ConsentWorkspace{{ID: w, Epoch: 1, Rights: initial, Projects: []ConsentProject{{ID: id, Epoch: 1, Rights: initial}}}}}
	view.Snapshot = view.fingerprint()
	choice := ConsentChoice{Snapshot: view.Snapshot, Name: "mine", WorkspaceID: w, AllProjects: true, FutureRead: true, Rights: rights}
	x, limits, err := view.selectLimits(choice)
	if err != nil || len(limits) != 1 || !slices.Equal(limits[0].Rights, initial) {
		t.Fatal("field ceiling not persisted")
	}
	now := view.Targets[0]
	now.Projects[0].Rights = append(initial, "R.list:filters.archived", "R.list:other")
	ps, _ := effectiveLimits(now, map[uuid.UUID]DelegatedProjectLimit{id: limits[0]})
	if !slices.Equal(ps[0].Rights, initial) || !slices.Contains(x.FutureKeys, "R.list:filters.open") || slices.Contains(x.FutureKeys, "R.list:other") {
		t.Fatal("catalog release expanded a grant")
	}
	choice.Rights = initial
	if _, _, err := view.selectLimits(choice); err == nil {
		t.Fatal("claimed a private field key")
	}
}
