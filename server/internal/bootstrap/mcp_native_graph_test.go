package bootstrap

import (
	"context"
	"fmt"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func (w *nativeWorld) run(t *testing.T, s mcp.NativeStep) mcp.NativeReceipt {
	t.Helper()
	w.prepare(t, &s)
	return w.execute(t, s, false)
}

func TestMCPNativeGraph(t *testing.T) {
	t.Parallel()
	w := newNativeWorld(t, "bob")
	one, two, three := w.newWorkItem(t), w.newWorkItem(t), w.newWorkItem(t)
	attach := w.command("W.attach_children", one)
	attach.Targets = []uuid.UUID{three, two}
	w.prepare(t, &attach)
	w.execute(t, attach, true)
	r := w.execute(t, attach, false)
	if r.Events != 2 || !slices.Contains(r.Targets, two) || !slices.Contains(r.Targets, three) {
		t.Fatal("missing child effect")
	}
	r = w.run(t, attach)
	if r.Changed || len(r.Unchanged) != 2 {
		t.Fatal("already attached child changed")
	}
	attach.Issue = two
	attach.Targets = []uuid.UUID{one}
	w.reject(t, attach)
	link := w.command("W.relate", one)
	link.Relation = "blocking"
	link.Targets = []uuid.UUID{three, two}
	w.prepare(t, &link)
	reordered := link
	reordered.Targets = []uuid.UUID{two, three}
	w.stale(t, reordered)
	r = w.execute(t, link, false)
	if r.Events != 2 || len(r.Targets) != 2 || len(r.Relations) != 2 || r.Resource != uuid.Nil() {
		t.Fatal("wrong relation count")
	}
	w.reject(t, link)
	relation := queryIDs(t, w.pool, "SELECT id FROM issue_relations WHERE issue_id=$1 AND related_issue_id=$2 AND relation_type='blocked_by' AND deleted_at IS NULL", three, one)
	if len(relation) != 1 || r.Relations[three] != relation[0] {
		t.Fatal("incorrect stored direction")
	}
	remove := w.command("W.unrelate", two)
	remove.Resource = relation[0]
	w.reject(t, remove)
	remove.Issue = one
	if w.run(t, remove).Events != 1 {
		t.Fatal("missing unrelate")
	}
}

func TestMCPNativeUnrelateEither(t *testing.T) {
	t.Parallel()
	w := newNativeWorld(t, "bob")
	ops := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Other", "OPS")
	w.makeMember(t, "bob", ops, shared.RoleMember)
	from := w.newWorkItemBy(t, "bob", ops, `{"name":"source"}`)
	member := queryIDs(t, w.pool, "SELECT id FROM project_members WHERE project_id=$1 AND member_id=$2", ops, w.ids["bob"])[0]
	w.send(t, "alice", "PATCH", "/api/v0/project-members/"+member.String(), `{"role":5}`, 200)
	to := w.newWorkItem(t)
	w.send(t, "alice", "POST", relationsOf(from), relating("blocking", to), 201)
	ids := queryIDs(t, w.pool, "SELECT id FROM issue_relations WHERE issue_id=$1 AND related_issue_id=$2", to, from)
	remove := w.command("W.unrelate", from)
	remove.Project, remove.Resource = ops, ids[0]
	w.reject(t, remove)
	w.ctx = shared.WithProjectScope(shared.WithActor(t.Context(), shared.Actor{UserID: w.ids["bob"], GrantID: uuid.NewV7()}), w.ids["bob"], w.acme,
		[]shared.ProjectGrant{{ProjectID: ops, OwnOnly: true}, {ProjectID: w.web}})
	if r := w.run(t, remove); !r.Changed || r.Events != 1 {
		t.Fatal("reverse endpoint authorization lost")
	}
}

func TestMCPNativeLifecycle(t *testing.T) {
	t.Parallel()
	w := newNativeWorld(t, "alice")
	root := w.newWorkItemIn(t, w.web, `{"name":"tree"}`)
	w.reject(t, w.command("W.archive", root))
	leaf := w.doneWorkItem(t)
	attach := w.command("W.attach_children", root)
	attach.Targets = []uuid.UUID{leaf}
	w.run(t, attach)
	for _, name := range []string{"W.archive", "W.unarchive", "W.archive"} {
		if r := w.run(t, w.command(name, leaf)); !r.Changed || r.Events != 1 {
			t.Fatal("lifecycle", name)
		}
	}
	remove := w.command("W.delete", root)
	if p := w.prepare(t, &remove); p.Count != 2 || len(p.Targets) != 2 {
		t.Fatal("archive child omitted")
	}
	for range 29 {
		w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":"child","parent_id":%q}`, root))
	}
	w.stale(t, remove)
	if p := w.prepare(t, &remove); p.Count != 31 || !slices.Contains(p.Targets, leaf) {
		t.Fatal("truncated tree")
	}
	extra := w.newWorkItem(t)
	w.send(t, "alice", "POST", relationsOf(root), relating("blocking", extra), 201)
	w.stale(t, remove)
	if p := w.prepare(t, &remove); len(p.Relations) != 1 {
		t.Fatal("missing relation effect")
	}
	// A comment attachment has both issue_id and comment_id. Issue deletion covers it.
	a := commentAsset(t, w.issueWorld, "alice", "new_comment", root, false)
	w.send(t, "alice", "POST", commentsOf(root), commentAssetsBody(t, "<p>tree</p>", a.Asset.ID), 201)
	w.stale(t, remove)
	if p := w.prepare(t, &remove); len(p.Files) != 1 || p.Files[0] != a.Asset.ID {
		t.Fatal("missing comment file")
	}
	w.execute(t, remove, true)
	if got := len(queryIDs(t, w.pool, "SELECT id FROM issues WHERE project_id=$1 AND deleted_at IS NULL", w.web)); got != 32 {
		t.Fatal("partial deletion after failed receipt", got)
	}
	r := w.execute(t, remove, false)
	if r.Events != 31 || len(r.Targets) != 31 || r.Revision != "" {
		t.Fatal("wrong deletion receipt")
	}
	if got := queryIDs(t, w.pool, "SELECT id FROM issues WHERE project_id=$1 AND deleted_at IS NULL", w.web); !slices.Equal(got, []uuid.UUID{extra}) {
		t.Fatal("incorrect deletion footprint")
	}
}

func TestMCPNativeGraphProtection(t *testing.T) {
	t.Parallel()
	w := newNativeWorld(t, "bob")
	source, target := w.newWorkItem(t), w.newWorkItem(t)
	add := w.command("W.relate", source)
	add.Targets, add.Relation = []uuid.UUID{target}, "blocking"
	w.prepare(t, &add)
	called := false
	_, err := w.port.Apply(w.ctx, add, mcp.NativeHooks{Protect: func(context.Context, mcp.NativeImpact) error { return shared.ErrNotVisible }, Receipt: func(context.Context, mcp.NativeReceipt) error { called = true; return nil }})
	if err == nil || called || len(queryIDs(t, w.pool, "SELECT id FROM issue_relations")) != 0 {
		t.Fatal("graph write bypassed denial")
	}
}
