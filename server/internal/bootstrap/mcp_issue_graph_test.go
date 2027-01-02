package bootstrap

import (
	"fmt"
	"testing"
)

func TestMCPGraphConnectionBoundary(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	source := w.newWorkItem(t)
	w.newWorkItem(t)
	ops := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Other", "OPS")
	other := w.newWorkItemIn(t, ops, `{"name":"out of scope"}`)
	w.send(t, "alice", "POST", relationsOf(source), relating("blocking", other), 201)
	admin := e.delegateIssues(t, "alice", nil)
	narrow := e.delegateIssues(t, "alice", nil, w.web)
	const tool = "relate_issues"
	row := admin.row(t, "WEB-1", "relations")
	remove := map[string]any{"action": "remove", "source": "WEB-1", "relation_ref": row["relation_ref"]}
	narrow.tool(t, tool, remove, "failed")
	remove["source"] = "WEB-2"
	admin.tool(t, tool, remove, "failed")
	args := map[string]any{"action": "add", "source": "WEB-2", "relation": "blocking", "targets": []any{"WEB-1", "OPS-1"}}
	narrow.tool(t, tool, args, "failed")
	args["targets"] = []any{"WEB-1", "web-1"}
	admin.tool(t, tool, args, "needs_input")
	if ids := queryIDs(t, w.pool, "SELECT id FROM issue_relations WHERE deleted_at IS NULL"); len(ids) != 1 {
		t.Fatal("partial graph update")
	}
	remove["source"] = "WEB-1"
	op := admin.approved(t, tool, remove)
	admin.tool(t, "continue_operation", op, "ok")
	if ids := queryIDs(t, w.pool, "SELECT id FROM issue_relations WHERE deleted_at IS NULL"); len(ids) != 0 {
		t.Fatal("approved removal did not take effect")
	}
}

func TestMCPGraphDowngradeAfterApproval(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	for range 3 {
		w.newWorkItem(t)
	}
	d := e.delegateIssues(t, "bob", nil, w.web)
	op := d.approved(t, "split_issue", map[string]any{"parent": "WEB-1", "existing_children": []any{"WEB-2", "WEB-3"}})
	member := queryIDs(t, w.pool, "SELECT id FROM project_members WHERE project_id=$1 AND member_id=$2", w.web, w.ids["bob"])[0]
	w.send(t, "alice", "PATCH", "/api/v0/project-members/"+member.String(), `{"role":5}`, 200)
	d.tool(t, "continue_operation", op, "failed")
	if ids := queryIDs(t, w.pool, "SELECT id FROM issues WHERE parent_id IS NOT NULL"); len(ids) != 0 {
		t.Fatal("attached children after downgrade")
	}
}

func TestMCPGraphCardinality(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.newWorkItem(t)
	targets := []any{}
	for n := range 21 {
		w.newWorkItem(t)
		targets = append(targets, fmt.Sprintf("WEB-%d", n+2))
	}
	d := e.delegateIssues(t, "alice", nil, w.web)
	const tool = "relate_issues"
	args := map[string]any{"action": "add", "source": "WEB-1", "relation": "blocking", "targets": targets}
	tooMany := mcpToolRequest(t, d.router, d.token, "2026-07-28", tool, args)
	mcpResult(t, tooMany, 400, -32602)
	args["preview"] = true
	for _, n := range []int{1, 2, 20} {
		args["targets"] = targets[:n]
		d.tool(t, tool, args, "previewed")
	}
	delete(args, "preview")
	op := d.approved(t, tool, args)
	d.tool(t, "continue_operation", op, "ok")
	ids := queryIDs(t, w.pool, "SELECT id FROM issue_relations WHERE deleted_at IS NULL")
	if len(ids) != 20 {
		t.Fatal("incorrect count", len(ids))
	}
}
