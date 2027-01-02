package bootstrap

import (
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func personalBranch(catalog mcp.Catalog, key string) (mcp.Branch, bool) {
	for _, tool := range catalog {
		for _, b := range tool.Branches {
			if b.Right == key {
				return b, true
			}
		}
	}
	return mcp.Branch{}, false
}

func (d delegatedIssues) personalCatalog(t *testing.T) mcp.Catalog {
	t.Helper()
	access, err := d.service.Access(t.Context(), d.token)
	if err != nil {
		t.Fatal(err)
	}
	return directoryFor(access.Active)
}
func TestMCPPersonalScopedCatalog(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	second := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Another", "OTHER")
	limited := e.delegateIssues(t, "alice", nil, w.web)
	checkLimited := func(d delegatedIssues) {
		t.Helper()
		catalog := d.personalCatalog(t)
		for _, k := range []string{"N.record", "N.mark_all", "N.folder", "N.rename"} {
			if _, ok := personalBranch(catalog, k); ok {
				t.Fatal("workspace capability offered", k)
			}
		}
		for _, k := range []string{"N.favorite_add", "N.move", "N.remove", "N.inbox", "N.preferences", "N.set_preferences"} {
			b, ok := personalBranch(catalog, k)
			if !ok || b.Input["folder"].Kind != "" || b.Input["changes"].Fields["navigation_project_limit"].Kind != "" {
				t.Fatal("project capability", k)
			}
		}
		if b, ok := personalBranch(catalog, "N.view_create"); !ok || !b.Input["project"].Required {
			t.Fatal("workspace view creation advertised")
		}
	}
	checkLimited(limited)
	limited.rejectPersonal(t, "display_preferences", planArgs{"action": "get", "target": "workspace"})
	limited.rejectPersonal(t, "organize_shortcuts", planArgs{"action": "folder", "name": "mine", "request_key": "folder"})
	limited.rejectPersonal(t, "update_notifications", planArgs{"action": "read", "kind": "both", "explicit_all": true, "request_key": "read"})
	// A project-level favorite has no child cascade. Its removal remains possible.
	w.favorID(t, "alice", "acme", `{"entity_type":"project","entity_id":"`+w.web.String()+`"}`)
	list := limited.tool(t, "organize_shortcuts", planArgs{"action": "favorites"}, "ok")
	ref := list["items"].([]any)[0].(planArgs)["ref"]
	cont := limited.approved(t, "organize_shortcuts", planArgs{"action": "remove", "target": ref, "request_key": "remove"})
	limited.tool(t, "continue_operation", cont, "ok")
	full := e.delegateIssues(t, "alice", nil)
	for _, k := range []string{"N.record", "N.mark_all", "N.folder", "N.rename"} {
		if _, ok := personalBranch(full.personalCatalog(t), k); !ok {
			t.Fatal("full directory", k)
		}
	}
	// A newly visible project is outside the grant. Restoring read-only
	// capability there must not restore workspace-wide writes.
	newer := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "New", "NEW")
	checkLimited(full)
	acc, err := full.service.Access(t.Context(), full.token)
	if err != nil {
		t.Fatal(err)
	}
	inboxSQL(t, e, `INSERT INTO oauth_project_limits(grant_id,project_id,membership_epoch,own_only,rights) VALUES($1,$2,1,false,ARRAY['R.issue','R.issue:issue'])`, acc.Grant.ID, newer)
	checkLimited(full)
	full.rejectPersonal(t, "display_preferences", planArgs{"action": "get", "target": "workspace"})
	entire := e.delegateIssues(t, "alice", nil)
	access, err := entire.service.Access(t.Context(), entire.token)
	if err != nil {
		t.Fatal(err)
	}
	inboxSQL(t, e, "UPDATE oauth_project_limits SET own_only=true WHERE grant_id=$1 AND project_id=$2", access.Grant.ID, second)
	catalog := entire.personalCatalog(t)
	if _, ok := personalBranch(catalog, "N.record"); ok {
		t.Fatal("trim in restricted directory")
	}
	if _, ok := personalBranch(catalog, "N.mark_all"); !ok {
		t.Fatal("own-only inbox unavailable")
	}
	seedInbox(t, e, "mentions", 2, second)
	inboxSQL(t, e, "UPDATE notifications SET issue_created_by_id=$1 WHERE project_id=$2 AND data->'issue'->>'sequence_id'='1'", w.ids["bob"], second)
	a, _, _ := mcpToolHTTP(t, e.router, entire.token, "2026-07-28", "update_notifications", planArgs{"action": "read", "kind": "mentions", "explicit_all": true, "request_key": "mine"})
	if a["status"] != "approval_required" {
		t.Fatal(a["status"], a["code"])
	}
	ctx, id, proof := approveNotificationIntent(t, e, a)
	result, err := e.service.HandoffApproval(ctx, id, proof, identity.HandoffInput{})
	if err != nil || result.Status != "ok" || queryInboxEffect(t, e) != 1 {
		t.Fatal("own-only mark", err, result.Status)
	}
}
