package bootstrap

import "testing"

// Verify real dispatcher calls all the way to the committed step and its
// audit, then replay by the original key and check there is only one effect.
func (d delegatedIssues) calledDiscussion(t *testing.T, tool, right string, args map[string]any, approve bool) {
	t.Helper()
	if approve {
		ref := d.approved(t, tool, args)
		d.tool(t, "continue_operation", ref, "ok")
	}
	for range 2 {
		row := draftReceipt(t, d.tool(t, tool, args, "ok"))
		if row["action"] != right || row["status"] != "ok" {
			t.Fatal("unexpected discussion receipt", right, row["action"], row["status"])
		}
	}
	if len(queryIDs(t, d.world.pool, `SELECT s.operation_id FROM mcp_operation_steps s JOIN mcp_operation_events e
        ON e.operation_id=s.operation_id AND e.step=s.step+1 WHERE s.code=$1 AND s.status='ok'
        AND s.committed_at IS NOT NULL AND e.kind='step' AND e.event='ok' AND e.xmin=s.xmin`, right)) != 1 {
		t.Fatal("missing or duplicate discussion step or audit", right)
	}
}

func (d delegatedIssues) deniedDiscussion(t *testing.T, tool string, args map[string]any) {
	t.Helper()
	before := len(queryIDs(t, d.world.pool, "SELECT id FROM mcp_operations"))
	mcpResult(t, mcpToolRequest(t, d.router, d.token, "2026-07-28", tool, args), 400, -32602)
	if len(queryIDs(t, d.world.pool, "SELECT id FROM mcp_operations")) != before {
		t.Fatal("denied discussion created a plan")
	}
}

func TestMCPCalledDiscussion(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	item := w.newWorkItem(t)
	comment := w.newComment(t, "bob", item)
	d := e.delegateIssues(t, "bob", nil)
	edit := func(view delegatedIssues) map[string]any {
		row := view.row(t, "WEB-1", "comments")
		return map[string]any{"issue": "WEB-1", "action": "edit", "comment_ref": row["ref"], "revision": row["revision"], "text": "Revised", "request_key": "edit"}
	}
	narrow := e.delegateIssues(t, "bob", []string{"D.edit"})
	narrow.deniedDiscussion(t, "discuss_issue", edit(narrow))
	d.calledDiscussion(t, "discuss_issue", "D.edit", edit(d), true)
	if len(queryIDs(t, w.pool, "SELECT id FROM issue_comments WHERE id=$1 AND actor_id=$2 AND comment_html='<p>Revised</p>' AND deleted_at IS NULL", comment.ID, d.user)) != 1 {
		t.Fatal("missing edited comment")
	}
	for _, action := range []string{"unsubscribe", "subscribe"} {
		narrow := e.delegateIssues(t, "bob", []string{"D." + action})
		input := map[string]any{"action": action, "issue": "WEB-1", "request_key": action}
		narrow.deniedDiscussion(t, "watch_or_react", input)
		d.calledDiscussion(t, "watch_or_react", "D."+action, input, false)
		ids := queryIDs(t, w.pool, "SELECT id FROM issue_subscribers WHERE issue_id=$1 AND subscriber_id=$2 AND deleted_at IS NULL", item, d.user)
		if (action == "subscribe" && len(ids) != 1) || (action == "unsubscribe" && len(ids) != 0) {
			t.Fatal("incorrect subscription", action)
		}
	}
}

func TestMCPCalledReactions(t *testing.T) {
	t.Parallel()
	for _, target := range []string{"issue", "comment"} {
		t.Run(target, func(t *testing.T) {
			t.Parallel()
			e := newExchangeRig(t)
			w := e.world
			item := w.newWorkItem(t)
			comment := w.newComment(t, "alice", item)
			d := e.delegateIssues(t, "bob", nil)
			for _, bad := range []string{"👍👍", "👍\u200d", "bad", "128077-"} {
				args := map[string]any{"action": "react", "issue": "WEB-1", "reaction": bad, "request_key": "invalid"}
				if target == "comment" {
					args["comment_ref"] = d.row(t, "WEB-1", "comments")["ref"]
				}
				d.tool(t, "watch_or_react", args, "needs_input")
			}
			if len(queryIDs(t, w.pool, "SELECT id FROM mcp_operations")) != 0 {
				t.Fatal("invalid reactions created an operation")
			}
			for _, action := range []string{"react", "unreact"} {
				narrow := e.delegateIssues(t, "bob", []string{"D." + action})
				reaction := "128077"
				if (target == "issue") == (action == "react") {
					reaction = "👍"
				}
				input := func(view delegatedIssues) map[string]any {
					args := map[string]any{"action": action, "issue": "WEB-1", "request_key": action, "reaction": reaction}
					if target == "comment" {
						args["comment_ref"] = view.row(t, "WEB-1", "comments")["ref"]
					}
					return args
				}
				narrow.deniedDiscussion(t, "watch_or_react", input(narrow))
				d.calledDiscussion(t, "watch_or_react", "D."+action, input(d), false)
				live := action == "react"
				query := "SELECT id FROM issue_reactions WHERE issue_id=$1 AND actor_id=$2 AND reaction='128077-65039' AND (deleted_at IS NULL)=$3"
				id := item
				if target == "comment" {
					query = "SELECT id FROM comment_reactions WHERE comment_id=$1 AND actor_id=$2 AND reaction='128077-65039' AND (deleted_at IS NULL)=$3"
					id = comment.ID
				}
				if len(queryIDs(t, w.pool, query, id, d.user, live)) != 1 {
					t.Fatal("wrong reaction", target, action)
				}
			}
		})
	}
}

func TestMCPCalledLinks(t *testing.T) {
	t.Parallel()
	for _, target := range []string{"issue", "module"} {
		t.Run(target, func(t *testing.T) {
			t.Parallel()
			e := newExchangeRig(t)
			w := e.world
			d := e.delegateIssues(t, "alice", nil)
			const tool = "manage_web_links"
			group := "W."
			query := "SELECT id FROM issue_links WHERE issue_id=$1 AND url=$2 AND (deleted_at IS NULL)=$3"
			host := w.newWorkItem(t)
			if target == "module" {
				group = "P."
				query = "SELECT id FROM module_links WHERE module_id=$1 AND url=$2 AND (deleted_at IS NULL)=$3"
				w.turnModulesOn(t, w.web)
				d.tool(t, "manage_module", map[string]any{"action": "create", "project": "WEB", "name": "Delivery", "request_key": "delivery"}, "ok")
				host = queryIDs(t, w.pool, "SELECT id FROM modules WHERE project_id=$1 AND deleted_at IS NULL", w.web)[0]
			}
			for _, action := range []string{"add", "edit", "delete"} {
				right := group + map[string]string{"add": "link", "edit": "edit_link", "delete": "delete_link"}[action]
				narrow := e.delegateIssues(t, "alice", []string{right})
				location := "https://example.invalid/initial"
				if action != "add" {
					location = "https://example.invalid/edited"
				}
				input := func(view delegatedIssues) map[string]any {
					args := map[string]any{"action": action, "parent": "WEB-1", "request_key": action}
					if action != "delete" {
						args["url"] = location
					}
					if target == "module" {
						parent := planningRow(t, view, "module", "Delivery")["ref"]
						args["parent"] = parent
						if action != "add" {
							data := view.tool(t, "plan_overview", map[string]any{"project": "WEB", "kind": "module", "plan": parent, "include": "links"}, "ok")
							links, _ := data["links"].([]any)
							if len(links) != 1 {
								t.Fatal("module link count", len(links))
							}
							args["link_ref"] = links[0].(map[string]any)["ref"]
						}
					} else if action != "add" {
						args["link_ref"] = view.row(t, "WEB-1", "links")["link_ref"]
					}
					return args
				}
				narrow.deniedDiscussion(t, tool, input(narrow))
				d.calledDiscussion(t, tool, right, input(d), action == "delete")
				if len(queryIDs(t, w.pool, query, host, location, action != "delete")) != 1 {
					t.Fatal("incorrect link mutation", right)
				}
			}
		})
	}
}
