package bootstrap

import (
	"slices"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/access"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestMCPWriteConsentActionsAreDistinct(t *testing.T) {
	t.Parallel()
	rights := consentActions("nerve.delegate")
	names := map[string]string{}
	for _, r := range rights {
		if !r.Write {
			continue
		}
		if prev := names[r.Label]; prev != "" {
			t.Errorf("same decision text for %s and %s", prev, r.Key)
		}
		names[r.Label] = r.Key
	}
	for _, scope := range []string{"nerve.read", "nerve.collaborate", "nerve.delegate"} {
		choices := consentActions(scope)
		roles := access.Eligibility{Workspace: shared.RoleAdmin, Project: shared.RoleAdmin}
		keys := eligibleKeys(choices, roles, false)
		tools := directoryFor(identity.ConsentWorkspace{Complete: true, Rights: workspaceCapabilities(choices, shared.RoleAdmin), Projects: []identity.ConsentProject{{Rights: keys}}})
		if scope == "nerve.delegate" && len(tools) != 43 {
			t.Error("unexpected issue tool count", len(tools))
		}
		if (scope == "nerve.read") == slices.Contains(keys, "C.resume") {
			t.Error("wrong continuation for scope")
		}
		for _, r := range choices {
			if r.Elevated && scope != "nerve.delegate" || scope == "nerve.read" && r.Write {
				t.Error("privileged choice", scope, r.Key)
			}
		}
	}
}

func TestMCPPersonalGrantProjection(t *testing.T) {
	t.Parallel()
	keys := func(scope string, role shared.Role) mcp.Choices {
		return capabilityKeys(eligibleKeys(consentActions(scope), access.Eligibility{Workspace: role, Project: role}, false))
	}
	g := keys("nerve.delegate", shared.RoleGuest)
	if !g["W.edit_intake:changes.title"] || g["W.edit_intake:changes.priority"] || g["T.accept"] || g["B.create"] || g["N.favorites"] || g["P.create_module"] {
		t.Error("guest ceiling")
	}
	collab := keys("nerve.collaborate", shared.RoleAdmin)
	if !collab["N.inbox"] || collab["B.list"] || collab["T.snooze"] || collab["F.upload"] || collab["X.preferences"] {
		t.Error("collaboration ceiling")
	}
	full := keys("nerve.delegate", shared.RoleAdmin)
	// T1 keeps the P5 project ceiling intact. Additional effects may
	// require workspace scope, archival, or a different membership state.
	for k := range (mcp.Contracts{}).PersonalCatalog().Choices() {
		if !full[k] {
			t.Error("admin missing", k)
		}
	}
	delete(full, "F.delete:action")
	for _, tool := range (mcp.Contracts{}).Released().Project(full, false) {
		for _, b := range tool.Branches {
			if b.Right == "F.delete" {
				t.Fatal("legacy cascade became standalone deletion")
			}
		}
	}
}

// Exercise the serialized cards, not just the source inventory. A restricted
// workspace role must not be upgraded by a more privileged project or vice versa.
func TestMCPPersonalRoleCards(t *testing.T) {
	t.Parallel()
	roles := []shared.Role{shared.RoleGuest, shared.RoleMember, shared.RoleAdmin}
	for _, workspace := range roles {
		for _, project := range roles {
			for _, scope := range []string{"nerve.read", "nerve.collaborate", "nerve.delegate"} {
				choices := consentActions(scope)
				for _, archived := range []bool{true, false} {
					facts := access.Eligibility{Workspace: workspace, Project: project}
					keys := eligibleKeys(choices, facts, archived)
					catalog := directoryFor(identity.ConsentWorkspace{Projects: []identity.ConsentProject{{Rights: keys}}})
					q := mcp.Query{Catalog: catalog}
					cards, next, ok := q.Cards("", 100)
					if !ok || next != "" || len(cards) != len(catalog) {
						t.Fatal("directory page")
					}
					for i, tool := range catalog {
						card := cards[i]
						schema := card["inputSchema"].(map[string]any)
						examples, _ := schema["examples"].([]map[string]any)
						if len(examples) != len(tool.Branches) {
							t.Errorf("role %v/%v %v missing examples %s (%d/%d)", workspace, project, scope, tool.Name, len(examples), len(tool.Branches))
							continue
						}
						for n, b := range tool.Branches {
							if !b.ValidInput(examples[n]) || !slices.Contains(keys, b.Right) || !branchVisible(b, facts, archived) {
								t.Fatal("invalid projected action", b.Right)
							}
							if project == shared.RoleGuest && (strings.HasPrefix(b.Right, "P.") || workspace != shared.RoleAdmin && strings.HasPrefix(b.Right, "T.")) {
								t.Fatal("guest project privilege", b.Right)
							}
							if workspace == shared.RoleGuest && (strings.HasPrefix(b.Right, "B.") || b.Right == "N.favorites") {
								t.Fatal("guest workspace privilege", b.Right)
							}
							if scope == "nerve.read" && b.Confirmation != 0 {
								t.Fatal("read-only action", b.Right)
							}
						}
					}
				}
			}
		}
	}
}

func TestMCPPersonalTitleIsSeparate(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.intakeOn(t)
	w.submit(t, "alice", `{"name":"Submission"}`)
	w.draftIn(t, `{"name":"Draft"}`)
	d := e.delegateIssues(t, "alice", []string{"W.title"})
	draft := draftCommand(t, d, "update")
	draft["changes"], draft["request_key"] = map[string]any{"title": "unexpected"}, "draft-title"
	for _, check := range []struct {
		tool string
		args map[string]any
	}{
		{"manage_drafts", draft},
		{"manage_drafts", map[string]any{"action": "create", "fields": map[string]any{"title": "unexpected"}, "request_key": "draft-create"}},
		{"edit_intake", map[string]any{"action": "update", "issue": "WEB-1", "changes": map[string]any{"title": "unexpected"}, "request_key": "intake-title"}},
		{"triage_intake", map[string]any{"decision": "accept", "issue": "WEB-1", "after_accept": map[string]any{"title": "unexpected"}}},
	} {
		r := mcpToolRequest(t, d.router, d.token, "2026-07-28", check.tool, check.args)
		mcpResult(t, r, 400, -32602)
	}
	if len(queryIDs(t, w.pool, "SELECT id FROM mcp_operations")) != 0 {
		t.Fatal("unauthorized intent")
	}
}

func TestMCPPersonalRequiresIssueAccess(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.intakeOn(t)
	d := e.delegateIssues(t, "alice", []string{"R.issue"})
	a, err := e.service.Access(t.Context(), d.token)
	if err != nil {
		t.Fatal(err)
	}
	q, err := e.composition.toolQuery(a)
	if err != nil {
		t.Fatal(err)
	}
	for _, tool := range q.Catalog {
		for _, b := range tool.Branches {
			if strings.HasPrefix(b.Right, "T.") || b.Right == "W.edit_intake" || b.Right == "W.delete_intake" || b.Right == "W.submit" || b.Right == "B.publish" {
				t.Errorf("missing required issue scope on %s", b.Right)
			}
		}
	}
	d.tool(t, "manage_drafts", map[string]any{"action": "list"}, "ok")
	d.tool(t, "list_intake", map[string]any{"project": "WEB"}, "ok")
}

func TestMCPPersonalReadOnlyDraft(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	e.world.draftIn(t, `{"name":"Draft"}`)
	d := e.delegateIssues(t, "alice", []string{"B.update", "B.delete", "B.publish", "B.create"})
	d.setLanguage(t, "zh-CN")
	args := draftCommand(t, d, "get")
	delete(args, "revision")
	reply, _, failed := mcpToolHTTP(t, d.router, d.token, "2026-07-28", "manage_drafts", args)
	summary, _ := reply["summary"].(string)
	if failed || summary == "" || strings.Contains(summary, "编辑") || strings.Contains(summary, "发布") || reply["next"] != nil {
		t.Fatal("read-only personal draft suggested a write")
	}
}

func TestMCPTriageClearAndRevision(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.intakeOn(t)
	bobDefaultAssignee(t, w)
	id := w.submit(t, "alice", `{"name":"Submission","target_date":"2035-03-23"}`).ID
	const tool = "triage_intake"
	accept := func(field string) map[string]any {
		return map[string]any{"issue": "WEB-1", "decision": "accept", "after_accept": map[string]any{"clear": []any{field}}}
	}
	reject := func(caller delegatedIssues, args map[string]any) {
		t.Helper()
		response := mcpToolRequest(t, caller.router, caller.token, "2026-07-28", tool, args)
		mcpResult(t, response, 400, -32602)
	}
	reject(e.delegateIssues(t, "alice", []string{"W.schedule"}), accept("due"))
	limited := e.delegateIssues(t, "alice", []string{"X.assignees_replace"})
	rows := limited.tool(t, "list_intake", map[string]any{"project": "WEB"}, "ok")
	row := rows["items"].([]any)[0].(map[string]any)
	clear := accept("assignees")
	clear["revision"] = row["revision"]
	reject(limited, clear)
	admin := e.delegateIssues(t, "alice", nil)
	reject(admin, accept("assignees"))
	reject(admin, map[string]any{"decision": "accept", "issue": "WEB-1", "revision": row["revision"]})
	if len(queryIDs(t, w.pool, "SELECT id FROM mcp_operations")) != 0 {
		t.Fatal("invalid intent stored")
	}
	op := admin.approved(t, tool, clear)
	if len(queryIDs(t, w.pool, "SELECT id FROM intake_issues WHERE issue_id=$1 AND status='pending'", id)) != 1 {
		t.Fatal("approving a high-risk replacement accepted the issue")
	}
	admin.tool(t, "continue_operation", op, "ok")
	if len(queryIDs(t, w.pool, "SELECT id FROM issues WHERE id=$1 AND target_date='2035-03-23'", id)) != 1 || len(queryIDs(t, w.pool, "SELECT id FROM issue_assignees WHERE issue_id=$1 AND deleted_at IS NULL", id)) != 0 {
		t.Fatal("cleared another field or retained the assignee")
	}
}
