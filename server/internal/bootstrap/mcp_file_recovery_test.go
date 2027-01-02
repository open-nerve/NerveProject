package bootstrap

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
	"uuid"

	assetdomain "github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestMCPUploadReceiptWithoutMetadataGrant(t *testing.T) {
	t.Parallel()
	project := uuid.NewV7()
	q := mcp.Query{Projects: []mcp.Project{{ID: project, Keys: mcp.Choices{"F.upload": true}}}}
	r := mcp.OperationRecord{Receipts: []mcp.StepReceipt{{Code: "F.upload", Resources: []uuid.UUID{project, uuid.NewV7()}}}}
	a := mcp.Answer{Status: "ok", Data: planArgs{}}
	err := (composition{}).fileProgress(t.Context(), q, r, &a)
	if err != nil || a.Data["stage"] != "unavailable" || !strings.Contains(a.Summary, "无法核对") || a.Data["file_ref"] != nil {
		t.Fatal("must distinguish a committed step from verified binding", err, a.Summary)
	}
}

func TestMCPUploadLostSettlement(t *testing.T) {
	t.Parallel()
	for _, missing := range []bool{false, true} {
		want := "ok"
		if missing {
			want = "unknown"
		}
		t.Run(want, func(t *testing.T) {
			t.Parallel()
			e := newExchangeRig(t)
			w, c := e.world, e.composition
			item := w.newWorkItem(t)
			d := e.delegateIssues(t, "alice", nil)
			op, person, id, token := d.approveAs(t, "attach_file", fileInput("WEB-1", "attachment"), "WEB-1")
			input := identity.HandoffInput{File: &identity.HandoffFile{Name: "small.txt", ContentType: "text/plain", Size: 5}}
			result, err := d.service.HandoffApproval(person, id, token, input)
			if err != nil || result.Upload == nil {
				t.Fatal("prepare")
			}
			signed := assetdomain.SignedRequest{Method: "PUT", URL: result.Upload.URL, ExpiresAt: result.Upload.ExpiresAt, Headers: map[string]string{}}
			for _, h := range result.Upload.Headers {
				signed.Headers[h.Name] = h.Value
			}
			assetRequest(t, w.base, signed, "hello", 204)
			a, err := e.service.Access(t.Context(), d.token)
			if err != nil {
				t.Fatal(err)
			}
			ctx := shared.WithActor(t.Context(), a.Actor())
			q, err := c.toolQuery(a)
			if err != nil {
				t.Fatal(err)
			}
			engine, err := c.operationEngine(ctx, e.service, a)
			if err != nil {
				t.Fatal(err)
			}
			r, err := engine.Store.Get(ctx, q.Binding, id, engine.Now())
			if err != nil {
				t.Fatal(err)
			}
			plan, err := (mcp.Contracts{}).OpenPlan(r, engine.Vault)
			if err != nil {
				t.Fatal(err)
			}
			q.Tool, q.Right = r.Tool, "F.upload"
			engine.Store = copyLostFinish{engine.Store}
			_, err = c.handoffFile(ctx, engine, q, r, plan.Steps[0], identity.HandoffInput{Complete: true})
			if !errors.Is(err, context.Canceled) {
				t.Fatal("no interrupted finish", err)
			}
			checks := mcp.PublicationChecks{Upload: c.asset.UploadedPublication}
			if missing {
				checks.Upload = nil
			}
			n, err := mcp.NewOperationRecovery(w.pool, c.tx.jobs, operationAudit(c.audit), checks).Recover(ctx, e.clock.Now().Add(35*time.Second), 1)
			if err != nil || n != 1 {
				t.Fatal("recover", n, err)
			}
			next := ""
			if missing {
				next = "get_operation"
			}
			for _, tool := range []string{"get_operation", "continue_operation"} {
				answer, _, _ := mcpToolHTTP(t, d.router, d.token, "2026-07-28", tool, op)
				recoveryDecision(t, answer, want, next)
			}
			if attachmentActivityCount(t, w, item) != 1 {
				t.Fatal("duplicated publication")
			}
		})
	}
}

func TestMCPFileReviewIdentifiesBothHosts(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	item := w.newWorkItem(t)
	w.newWorkItem(t)
	uploadedAssetHTTP(t, w, "alice", "ISSUE_ATTACHMENT", attachmentScope("issue", item), "small.txt", "text/plain", []byte("hello"))
	d := e.delegateIssues(t, "alice", nil)
	rows := d.tool(t, "get_files", map[string]any{"parent": "WEB-1", "include": "metadata"}, "ok")
	ref := rows["files"].([]any)[0].(map[string]any)["file_ref"]
	d.approveAs(t, "manage_file", map[string]any{"action": "copy", "file": ref, "destination": "WEB-2", "request_key": "both-hosts"}, "WEB-1", "WEB-2")
	d.approveAs(t, "manage_file", map[string]any{"action": "delete", "file": ref, "request_key": "single-host"}, "WEB-1")
	d.approveAs(t, "get_files", map[string]any{"include": "open", "file": ref, "request_key": "read-host"}, "WEB-1")
}

func TestMCPWorkspaceUploadCannotSurviveCoverageLoss(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	d := e.delegateIssues(t, "alice", nil)
	data := d.tool(t, "manage_drafts", map[string]any{"action": "create", "fields": map[string]any{"title": "Workspace draft"}, "request_key": "fresh"}, "ok")
	ref := draftReceipt(t, data)["resource_ref"].(string)
	_, ctx, id, key := d.approveAs(t, "attach_file", fileInput(ref, "draft"))
	createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Later", "LTR")
	acc, err := e.service.Access(t.Context(), d.token)
	if err != nil || acc.Active.Complete {
		t.Fatal("expected valid partial grant", err)
	}
	input := identity.HandoffInput{File: &identity.HandoffFile{Name: "small.txt", ContentType: "text/plain", Size: 5}}
	if _, err := d.service.HandoffApproval(ctx, id, key, input); err == nil {
		t.Fatal("approved with stale coverage")
	}
	if len(queryIDs(t, w.pool, "SELECT target_id FROM mcp_file_reservations WHERE operation_id=$1", id)) != 0 {
		t.Fatal("reserved after access change")
	}
}

func TestMCPFileCopyBindsOwnDraftAndBack(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	item := w.newWorkItem(t)
	w.newWorkItem(t)
	w.draftIn(t, `{"name":"Private review"}`)
	uploadedAssetHTTP(t, w, "alice", "ISSUE_ATTACHMENT", attachmentScope("issue", item), "small.txt", "text/plain", []byte("hello"))
	d := e.delegateIssues(t, "alice", nil)
	draft := draftCommand(t, d, "get")["draft"]
	rows := d.tool(t, "get_files", map[string]any{"parent": "WEB-1", "include": "metadata"}, "ok")
	ref := rows["files"].([]any)[0].(map[string]any)["file_ref"]
	for _, target := range []struct {
		dest      any
		name, key string
	}{{draft, "Private review", "draft-in"}, {"WEB-2", "WEB-2", "draft-out"}} {
		args := map[string]any{"action": "copy", "file": ref, "destination": target.dest, "request_key": target.key}
		plan, _, _, _ := d.approveAs(t, "manage_file", args, target.name, "Private review")
		d.tool(t, "continue_operation", plan, "ok")
		data := d.tool(t, "get_operation", plan, "ok")
		if data["stage"] != "bound" || data["file_ref"] == nil {
			t.Fatal("copy not bound")
		}
		ref = data["file_ref"]
	}
}
