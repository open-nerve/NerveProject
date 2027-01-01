package bootstrap

import (
	"reflect"
	"testing"
)

func TestMCPLifecycleCoverageAndDrift(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	root := w.newWorkItem(t)
	leaf := w.newWorkItemIn(t, w.web, `{"name":"terminal","state_id":"`+w.done.String()+`","parent_id":"`+root.String()+`"}`)
	w.send(t, "alice", "POST", "/api/v0/issues/"+leaf.String()+"/archive", "", 200)
	for range 29 {
		w.newWorkItemIn(t, w.web, `{"name":"child","parent_id":"`+root.String()+`"}`)
	}
	ops := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Sensitive", "OPS")
	other := w.newWorkItemIn(t, ops, `{"name":"sensitive"}`)
	const tool = "archive_or_delete_issue"
	args := map[string]any{"action": "delete", "issue": "WEB-1"}
	narrow := e.delegateIssues(t, "alice", nil, w.web)
	var previousDirectory any
	deny := func() {
		t.Helper()
		const list = `{"jsonrpc":"2.0","id":4,"method":"tools/list","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{"name":"test","version":"1"}}}}`
		response := mcpPost(t, narrow.router, list, "2026-07-28", "tools/list", "", "Authorization", "Bearer "+narrow.token)
		directory := mcpResult(t, response, 200, 0).Result["tools"]
		if directory == nil || previousDirectory != nil && !reflect.DeepEqual(previousDirectory, directory) {
			t.Fatal("hidden dependencies changed the directory")
		}
		previousDirectory = directory
		response = mcpToolRequest(t, narrow.router, narrow.token, "2026-07-28", tool, args)
		mcpResult(t, response, 400, -32602)
	}
	deny()
	w.send(t, "alice", "POST", relationsOf(root), relating("blocking", other), 201)
	deny()
	admin := e.delegateIssues(t, "alice", nil)
	op := admin.approved(t, tool, args)
	w.newWorkItemIn(t, w.web, `{"name":"late","parent_id":"`+root.String()+`"}`)
	admin.tool(t, "continue_operation", op, "failed")
	op = admin.approved(t, tool, args)
	host := w.newWorkItemIn(t, w.web, `{"name":"host","parent_id":"`+root.String()+`"}`)
	admin.tool(t, "continue_operation", op, "failed")
	op = admin.approved(t, tool, args)
	attachment := commentAsset(t, w, "alice", "new_comment", host, false)
	w.send(t, "alice", "POST", commentsOf(host), commentAssetsBody(t, "<p>late</p>", attachment.Asset.ID), 201)
	admin.tool(t, "continue_operation", op, "failed")
	for _, right := range []string{"F.delete", "X.file"} {
		limited := e.delegateIssues(t, "alice", []string{right})
		limited.tool(t, tool, args, "needs_input")
	}
	deny()
	if ids := queryIDs(t, w.pool, "SELECT id FROM issues WHERE deleted_at IS NOT NULL"); len(ids) != 0 {
		t.Fatal("host deleted")
	}
	if ids := queryIDs(t, w.pool, "SELECT id FROM issue_relations WHERE deleted_at IS NOT NULL"); len(ids) != 0 {
		t.Fatal("edge deleted")
	}
	if ids := queryIDs(t, w.pool, "SELECT id FROM file_assets WHERE deleted_at IS NOT NULL"); len(ids) != 0 {
		t.Fatal("file deleted")
	}
	op = admin.approved(t, tool, args)
	admin.tool(t, "continue_operation", op, "ok")
	admin.tool(t, "continue_operation", op, "ok")
	if ids := queryIDs(t, w.pool, "SELECT id FROM issues WHERE deleted_at IS NULL"); len(ids) != 1 || ids[0] != other {
		t.Fatal("wrong subtree")
	}
	if ids := queryIDs(t, w.pool, "SELECT id FROM issue_relations WHERE deleted_at IS NULL"); len(ids) != 0 {
		t.Fatal("edge retained")
	}
	if ids := queryIDs(t, w.pool, "SELECT id FROM file_assets WHERE deleted_at IS NULL"); len(ids) != 0 {
		t.Fatal("file retained")
	}
}
