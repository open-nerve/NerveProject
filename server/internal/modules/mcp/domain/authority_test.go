package domain

import (
	"maps"
	"testing"
	"time"
	"uuid"
)

func TestDelegationByTarget(t *testing.T) {
	user, client, workspace, a, b := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	now := time.Now()
	id := Binding{User: user, Workspace: workspace, Client: client.String(), Connection: uuid.New(), Grant: uuid.New(), Version: 1, Resource: "https://example.org/api/mcp", Issuer: "https://example.org"}
	all := available().Choices()
	guest := maps.Clone(all)
	delete(guest, "W.update")
	project := func(id uuid.UUID, own bool, keys Choices) Limit {
		return Limit{Project: id, Epoch: 1, Keys: keys, OwnOnly: own}
	}
	grant := Delegation{Binding: id, Expires: now.Add(time.Minute), Epoch: 3, ClientKeys: all, Projects: []Limit{project(a, false, all), project(b, true, guest)}}
	current := Current{Binding: id, Epoch: 3, Active: true, Projects: []Limit{project(a, true, guest), project(b, false, all)}}
	// Downgrade on A and promotion on B leave only own reads on both.
	check := func(n int, c Current, d Delegation, r string) {
		t.Helper()
		got := d.Eligible(c, now, r)
		if len(got) != n {
			t.Fatalf("%s: got %v want %d", r, got, n)
		}
		for _, l := range got {
			if !l.OwnOnly || l.Keys["W.update"] {
				t.Fatal("cross-project union", l)
			}
		}
	}
	check(2, current, grant, "R.issue")
	check(0, current, grant, "W.update")
	check(0, current, grant, "unknown")
	for _, mutate := range []func(*Current){
		func(c *Current) { c.Epoch++ }, func(c *Current) { c.Active = false }, func(c *Current) { c.User = uuid.New() },
		func(c *Current) { c.Workspace = uuid.New() }, func(c *Current) { c.Grant = uuid.New() }, func(c *Current) { c.Version++ },
		func(c *Current) { c.Connection = uuid.New() }, func(c *Current) { c.Client = "" }, func(c *Current) { c.Resource += "/" },
		func(c *Current) { c.Issuer = "other" }, func(c *Current) { c.Projects = nil },
	} {
		c := current
		mutate(&c)
		check(0, c, grant, "R.issue")
	}
	if got := grant.Eligible(current, grant.Expires, "R.issue"); len(got) > 0 {
		t.Fatal("expired")
	}
	current.Projects[0].Epoch++
	check(1, current, grant, "R.issue")
	current.Projects[1].Project = uuid.New()
	check(0, current, grant, "R.issue")
	if (Delegation{}).Matches(Current{}, now) {
		t.Fatal("anonymous")
	}
}

func TestBoundedCandidatePage(t *testing.T) {
	a, b := uuid.New(), uuid.New()
	// Native repository receives only visible targets before its limit/count.
	type row struct {
		p    uuid.UUID
		own  bool
		name string
	}
	rows := []row{{b, true, "hidden"}, {a, false, "other"}, {a, true, "visible"}, {b, true, "also hidden"}}
	allowed := []Limit{{Project: a, OwnOnly: true}}
	var selected []string
	for _, i := range rows {
		if Within(allowed, i.p, i.own) {
			selected = append(selected, i.name)
		}
	}
	if len(selected) != 1 || selected[0] != "visible" {
		t.Fatal(selected)
	}
	if Within(allowed, rows[0].p, rows[0].own) {
		t.Fatal("post-filter mutation no longer distinguished")
	}
}
