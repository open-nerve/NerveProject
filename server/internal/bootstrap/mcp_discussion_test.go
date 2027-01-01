package bootstrap

import (
	"context"
	"crypto/rand"
	"strings"
	"testing"
	"uuid"

	identityapp "github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type delegatedIssues struct {
	*exchangeRig
	user  uuid.UUID
	token string
}

func (e *exchangeRig) delegateIssues(t *testing.T, who string, omit []string, projects ...uuid.UUID) delegatedIssues {
	t.Helper()
	user := e.world.ids[who]
	return delegatedIssues{e, user, e.omitRightsToken(t, user, e.world.acme, "nerve.delegate", false, omit, projects...)}
}

func (d delegatedIssues) tool(t *testing.T, name string, args map[string]any, status string) map[string]any {
	t.Helper()
	a, _, _ := mcpToolHTTP(t, d.router, d.token, "2026-07-28", name, args)
	if a["status"] != status || status != "ok" && a["written"] == true {
		t.Fatal(name, status, "received", a["status"], a["code"], a["written"])
	}
	data, _ := a["data"].(map[string]any)
	return data
}

func (d delegatedIssues) row(t *testing.T, issue, section string) map[string]any {
	t.Helper()
	data := d.tool(t, "get_issue", map[string]any{"issue": issue, "include": []any{section}}, "ok")
	rows, _ := data[section].([]any)
	if len(rows) != 1 {
		t.Fatal("unexpected", section, len(rows))
	}
	row, _ := rows[0].(map[string]any)
	return row
}

func (d delegatedIssues) approved(t *testing.T, name string, args map[string]any) map[string]any {
	t.Helper()
	op, _, _, _ := d.approveAs(t, name, args)
	return op
}

func (d delegatedIssues) approveAs(t *testing.T, name string, args map[string]any, expected ...string) (map[string]any, context.Context, uuid.UUID, string) {
	t.Helper()
	data := d.tool(t, name, args, "approval_required")
	raw, _ := data["approval_url"].(string)
	id, err := uuid.Parse(strings.TrimPrefix(raw, testPublicURL+"/settings/connections#approval="))
	if err != nil {
		t.Fatal("approval locator")
	}
	ctx := identityapp.WithBrowser(t.Context(), rand.Text())
	actor := shared.Actor{UserID: d.user}
	if err := d.world.pool.QueryRow(ctx, "SELECT id FROM auth_sessions WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1", d.user).Scan(&actor.SessionID); err != nil {
		t.Fatal(err)
	}
	ctx = shared.WithActor(ctx, actor)
	row, token, err := d.service.PresentApproval(ctx, id)
	if err != nil || row.Tool != name || len(row.Changes) == 0 {
		t.Fatal("approval", err)
	}
	for _, part := range expected {
		if !strings.Contains(strings.Join(row.Changes, " "), part) {
			t.Fatalf("missing approval detail %q", part)
		}
	}
	proof := ""
	if row.HighRisk {
		proof, err = d.service.VerifyApproval(ctx, id, token, "Tr0ub4dor&3")
		if err != nil {
			t.Fatal("verify", err)
		}
	}
	if err := d.service.DecideApproval(ctx, id, token, true, proof); err != nil {
		t.Fatal("decision", err)
	}
	return map[string]any{"operation_ref": data["operation_ref"]}, ctx, id, token
}

func TestMCPDiscussionOriginAndFiles(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	id := w.newWorkItem(t)
	w.newWorkItem(t)
	file := commentAsset(t, w, "bob", "new_comment", id, false)
	var c answeredComment
	decodeAnswer(t, w.send(t, "bob", "POST", commentsOf(id), commentAssetsBody(t, "<p>files</p>", file.Asset.ID), 201), &c)
	const tool = "discuss_issue"
	admin := e.delegateIssues(t, "alice", nil)
	comment := admin.row(t, "WEB-1", "comments")
	admin.tool(t, tool, map[string]any{"action": "edit", "issue": "WEB-1", "comment_ref": comment["ref"], "revision": comment["revision"], "text": "not mine"}, "failed")
	args := map[string]any{"action": "delete", "issue": "WEB-2", "comment_ref": comment["ref"]}
	admin.tool(t, tool, args, "failed")
	args["issue"] = "WEB-1"
	for _, key := range []string{"F.delete", "X.file"} {
		limited := e.delegateIssues(t, "alice", []string{key})
		limited.tool(t, tool, args, "failed")
		args["comment_ref"] = limited.row(t, "WEB-1", "comments")["ref"]
		limited.tool(t, tool, args, "needs_input")
	}
	args["comment_ref"] = comment["ref"]
	op := admin.approved(t, tool, args)
	if _, err := w.pool.Exec(t.Context(), "UPDATE file_assets SET storage_revision=storage_revision+1 WHERE id=$1", file.Asset.ID); err != nil {
		t.Fatal(err)
	}
	admin.tool(t, "continue_operation", op, "failed")
	if len(queryIDs(t, w.pool, "SELECT id FROM issue_comments WHERE id=$1 AND deleted_at IS NULL", c.ID)) != 1 ||
		len(queryIDs(t, w.pool, "SELECT id FROM file_assets WHERE id=$1 AND deleted_at IS NULL", file.Asset.ID)) != 1 {
		t.Fatal("partially deleted after file drift")
	}
}
