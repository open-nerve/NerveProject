package bootstrap

import (
	"net/http"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Creation and editing an ordinary issue do not have to touch the project's
// settings or a file. The exact deletion set is part of the decision.
func TestMCPAdminProjectDeletionBindsIssueCascade(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	ops := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Other", "OPS")
	other := w.newWorkItemIn(t, ops, `{"name":"Other"}`)
	d := e.delegateIssues(t, "alice", nil)
	d.setLanguage(t, "zh-CN")
	action := map[string]any{"action": "delete", "project": "WEB"}
	deny := func(op map[string]any) {
		t.Helper()
		d.tool(t, "continue_operation", op, "failed")
		if len(queryIDs(t, w.pool, "SELECT id FROM projects WHERE id=$1 AND deleted_at IS NULL", w.web)) != 1 {
			t.Fatal("project deleted despite new work")
		}
	}
	op := d.approved(t, "manage_project", action)
	task := w.newWorkItemBy(t, "bob", w.web, `{"name":"Added after review"}`)
	deny(op)
	op, _, _, _ = d.approveAs(t, "manage_project", action, "1 条工作项")
	w.send(t, "bob", http.MethodPatch, "/api/v0/issues/"+task.String(), `{"name":"Edited after review"}`, http.StatusOK)
	deny(op)
	op = d.approved(t, "manage_project", action)
	w.send(t, "alice", http.MethodPost, relationsOf(other), relating("blocked_by", task), http.StatusCreated)
	deny(op)
	op = d.approved(t, "manage_project", action)
	// Another project is not part of the cascade merely because a single
	// relation has one endpoint in it.
	w.newWorkItemIn(t, ops, `{"name":"Unrelated"}`)
	d.tool(t, "continue_operation", op, "ok")
}

func TestMCPAdminProjectIssueScopeRevision(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	ops := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Other", "OPS")
	task := w.newWorkItem(t)
	other := w.newWorkItemIn(t, ops, `{"name":"Other"}`)
	w.send(t, "alice", http.MethodPost, relationsOf(other), relating("blocked_by", task), http.StatusCreated)
	listSeedSQL(t, w, "UPDATE issues SET archived_at=now() WHERE id=$1", task)
	d := e.delegateIssues(t, "alice", nil)
	a, err := d.service.Access(t.Context(), d.token)
	if err != nil {
		t.Fatal("delegation")
	}
	ctx := memberQuery(t, d).PersonalScope(shared.WithActor(t.Context(), a.Actor()))
	stamp := func(project uuid.UUID, want int) string {
		t.Helper()
		v, count, err := e.composition.issue.ScopeRevision(ctx, w.acme, project, false, w.web, ops)
		if err != nil || count != want || len(v) != 64 {
			t.Fatal("unexpected work item footprint", count, err)
		}
		return v
	}
	web := stamp(w.web, 1)
	whole := stamp(uuid.Nil(), 2)
	createDraftHTTP(t, w, "bob", `{"payload":{}}`)
	if web != stamp(w.web, 1) || whole == stamp(uuid.Nil(), 2) {
		t.Error("unplaced draft belonged to the wrong scope")
	}
	listSeedSQL(t, w, "UPDATE issue_relations SET deleted_at=now() WHERE related_issue_id=$1", task)
	next := stamp(w.web, 1)
	if web == next {
		t.Error("relationship initiated by a different project missing")
	}
	// A business clock can return the same timestamp more than once.
	listSeedSQL(t, w, "UPDATE issues SET name='Same timestamp' WHERE id=$1", task)
	if next == stamp(w.web, 1) {
		t.Error("a new row revision with the same timestamp was ignored")
	}
	own := shared.WithProjectScope(ctx, d.user, w.acme, []shared.ProjectGrant{{ProjectID: w.web}, {ProjectID: ops, OwnOnly: true}})
	if v, n, err := e.composition.issue.ScopeRevision(own, w.acme, w.web, false, w.web, ops); err == nil || n != 0 || v != "" {
		t.Error("narrowed caller could infer effects")
	}
}
