package bootstrap

import (
	"crypto/rand"
	"encoding/json"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	assetdomain "github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	identityapp "github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func TestMCPFileMetadataDoesNotJoinUnrelatedHostGrants(t *testing.T) {
	t.Parallel()
	live := (mcp.Contracts{}).Released()
	for _, only := range []string{"B.get", "R.issue"} {
		projects := make([]identity.ConsentProject, 2)
		for key := range live.Choices() {
			if key != "R.files:parent" {
				projects[0].Rights = append(projects[0].Rights, key)
			}
			if key == "B.get" && only != key || key == "R.issue" && only != key {
				continue
			}
			projects[1].Rights = append(projects[1].Rights, key)
		}
		actual := scopedDirectory(identity.ConsentWorkspace{Projects: projects}, live)
		var required []string
		for _, tool := range actual {
			for _, b := range tool.Branches {
				if b.Right == "R.files" {
					required = b.Input["parent"].Requires
				}
			}
		}
		if !slices.Contains(required, only) {
			t.Errorf("expected only %s as a file listing host, got %v", only, required)
		}
	}
}

func TestMCPFileMetadataRequiresUsableCommentGrant(t *testing.T) {
	t.Parallel()
	live := (mcp.Contracts{}).Released()
	project := uuid.NewV7()
	file := asset.FileFacts{Uploaded: true, Host: asset.Host{ProjectID: project, Scope: asset.FileScopeRef{Kind: asset.ScopeNewComment}}}
	for _, omit := range []string{"", "D.add:issue", "D.add:text", "F.bind", "F.upload", "F.upload:parent", "R.files:file"} {
		local := live.Choices()
		delete(local, omit)
		q := mcp.Query{Catalog: live.Project(live.Choices(), false), Projects: []mcp.Project{
			{ID: uuid.NewV7(), Keys: live.Choices()},
			{ID: project, Keys: local},
		}}
		info := fileInfo(q, file)
		if info["status"] != "waiting_comment" || (info["attachment_ref"] != nil) != (omit == "") {
			t.Errorf("incorrect local attachment grant without %q", omit)
		}
	}
}

func fileInput(parent, purpose string) map[string]any {
	return map[string]any{"parent": parent, "purpose": purpose, "name": "small.txt", "size": float64(5), "media_type": "text/plain", "request_key": "file-" + purpose}
}

func TestMCPFileHandoffBoundaries(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	item := w.newWorkItem(t)
	uploadedAssetHTTP(t, w, "alice", "ISSUE_ATTACHMENT", attachmentScope("issue", item), "small.txt", "text/plain", []byte("hello"))
	d := e.delegateIssues(t, "alice", nil)
	data := d.tool(t, "get_files", map[string]any{"parent": "WEB-1", "include": "metadata"}, "ok")
	rows, ok := data["files"].([]any)
	if !ok || len(rows) != 1 {
		t.Fatal("expected a single visible attachment")
	}
	file := rows[0].(map[string]any)["file_ref"]
	if file == nil {
		t.Fatal("missing opaque reference")
	}
	d.tool(t, "get_files", map[string]any{"include": "metadata", "file": file}, "ok")
	d.tool(t, "attach_file", fileInput("WEB-404", "attachment"), "needs_input")
	unsafe := fileInput("WEB-1", "attachment")
	unsafe["name"] = "/tmp/private"
	d.tool(t, "attach_file", unsafe, "needs_input")
	op := d.approved(t, "attach_file", fileInput("WEB-1", "attachment"))
	d.tool(t, "continue_operation", op, "pending")
	open := d.approved(t, "get_files", map[string]any{"include": "open", "file": file, "request_key": "open"})
	d.tool(t, "continue_operation", open, "pending")
	for _, out := range []any{data, op, open} {
		raw, _ := json.Marshal(out)
		for _, v := range []string{"signature=", "/content?", "/api/v0/asset-transfers", "hello", "/tmp/", "X-Amz-"} {
			if strings.Contains(string(raw), v) {
				t.Fatal("protected information escaped")
			}
		}
	}
	if attachmentActivityCount(t, w, item) != 1 {
		t.Fatal("handoff or metadata read wrote an attachment")
	}
}

func TestMCPFileBrowserCompletionAndNewComment(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	item := w.newWorkItem(t)
	w.newWorkItem(t)
	d := e.delegateIssues(t, "alice", nil)
	for _, purpose := range []string{"attachment", "comment"} {
		op, ctx, id, token := d.approveAs(t, "attach_file", fileInput("WEB-1", purpose))
		post := func(in identity.HandoffInput) (identity.HandoffResult, error) {
			return d.service.HandoffApproval(ctx, id, token, in)
		}
		input := identity.HandoffInput{File: &identity.HandoffFile{Name: "small.txt", ContentType: "text/plain", Size: 5}}
		if _, err := d.service.HandoffApproval(identityapp.WithBrowser(ctx, rand.Text()), id, token, input); err == nil {
			t.Fatal("switched browser")
		}
		for _, file := range []identity.HandoffFile{{Name: "other.txt", Size: 5, ContentType: "text/plain"}, {Name: "small.txt", Size: 6, ContentType: "text/plain"}, {Name: "small.txt", Size: 5, ContentType: "image/png"}} {
			if _, err := post(identity.HandoffInput{File: &file}); err == nil {
				t.Fatal("wrong file accepted")
			}
		}
		result, err := post(input)
		if err != nil || result.Upload == nil || result.Status != "waiting_upload" {
			t.Fatalf("reserve %T", err)
		}
		if _, err := post(input); err == nil {
			t.Fatal("retry created a second reservation")
		}
		signed := assetdomain.SignedRequest{Method: "PUT", URL: result.Upload.URL, ExpiresAt: result.Upload.ExpiresAt, Headers: map[string]string{}}
		for _, header := range result.Upload.Headers {
			signed.Headers[header.Name] = header.Value
		}
		assetRequest(t, w.base, signed, "hello", 204)
		result, err = post(identity.HandoffInput{Complete: true})
		if err != nil {
			t.Fatalf("complete %T", err)
		}
		if _, err := post(identity.HandoffInput{Complete: true}); err == nil {
			t.Fatal("reused handoff")
		}
		data := d.tool(t, "get_operation", op, "ok")
		if purpose == "comment" {
			if result.Status != "waiting_comment" || data["stage"] != "waiting_comment" || data["attachment_ref"] == nil {
				t.Fatal("premature binding", result.Status)
			}
			if data["file_ref"] == nil {
				t.Fatal("missing file evidence")
			}
			d.tool(t, "manage_file", map[string]any{"file": data["file_ref"], "action": "copy", "destination": "WEB-2", "request_key": "unposted"}, "failed")
			in := map[string]any{"action": "add", "issue": "WEB-2", "text": "review", "attachment_refs": []any{data["attachment_ref"]}, "request_key": "discuss"}
			d.tool(t, "discuss_issue", in, "failed")
			in["issue"] = "WEB-1"
			d.tool(t, "discuss_issue", in, "ok")
			if d.tool(t, "get_operation", op, "ok")["stage"] != "bound" {
				t.Fatal("did not observe binding")
			}
			continue
		}
		if result.Status != "bound" || data["stage"] != "bound" || attachmentActivityCount(t, w, item) != 1 {
			t.Fatal("not bound once")
		}
		file := data["file_ref"]
		open, c, oid, tok := d.approveAs(t, "get_files", map[string]any{"file": file, "include": "open", "request_key": "open-local"})
		read, err := d.service.HandoffApproval(c, oid, tok, identity.HandoffInput{})
		if err != nil || read.Status != "opened" || read.URL == "" || read.ExpiresAt.Before(time.Now()) {
			t.Fatalf("open %T", err)
		}
		if assetRequest(t, w.base, assetdomain.SignedRequest{Method: "GET", URL: read.URL, ExpiresAt: read.ExpiresAt}, "", 200) != "hello" {
			t.Fatal("read bytes")
		}
		safe, _ := json.Marshal(d.tool(t, "get_operation", open, "ok"))
		if strings.Contains(string(safe), read.URL) {
			t.Fatal("leaked signed request")
		}
		remove := d.approved(t, "manage_file", map[string]any{"action": "delete", "file": file, "request_key": "delete-local"})
		d.tool(t, "continue_operation", remove, "ok")
		d.tool(t, "continue_operation", remove, "ok")
	}
}

func TestMCPFilePageScopeAndBudget(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	item := w.newWorkItem(t)
	w.newWorkItem(t)
	for range 10 {
		uploadedAssetHTTP(t, w, "alice", "ISSUE_ATTACHMENT", attachmentScope("issue", item), strings.Repeat("汉", 60)+".txt", "text/plain", []byte("hello"))
	}
	d := e.delegateIssues(t, "alice", nil)
	args := map[string]any{"include": "metadata", "parent": "WEB-1"}
	seen := map[string]bool{}
	for calls := 0; calls < 10; calls++ {
		out, _, _ := mcpToolHTTP(t, d.router, d.token, "2026-07-28", "get_files", args)
		if out["status"] != "ok" {
			t.Fatal("metadata budget")
		}
		files := out["data"].(map[string]any)["files"].([]any)
		for _, row := range files {
			ref := row.(map[string]any)["file_ref"].(string)
			if seen[ref] {
				t.Fatal("duplicate")
			}
			seen[ref] = true
		}
		if out["truncated"] == false {
			break
		}
		next, ok := out["next"].(map[string]any)
		if !ok {
			t.Fatal("no continuation")
		}
		args = next["arguments"].(map[string]any)
		d.tool(t, "get_files", map[string]any{"include": "metadata", "parent": "WEB-2", "cursor": args["cursor"]}, "needs_input")
	}
	if len(seen) != 10 {
		t.Fatal("incomplete listing", len(seen))
	}
}

func TestMCPPersonalPlanDictionaries(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.turnCyclesOn(t, w.web)
	w.turnModulesOn(t, w.web)
	d := e.delegateIssues(t, "alice", nil)
	for _, kind := range []string{"cycle", "module"} {
		d.tool(t, "manage_"+kind, map[string]any{"action": "create", "project": "WEB", "name": "Active", "request_key": "new-" + kind}, "ok")
		data := d.tool(t, "get_project", map[string]any{"include": kind + "s", "project": "WEB"}, "ok")
		rows := data[kind+"s"].([]any)
		if len(rows) != 1 {
			t.Fatal("missing active names")
		}
		ref := rows[0].(map[string]any)["ref"]
		d.tool(t, "plan_overview", map[string]any{"project": "WEB", "kind": kind, "plan": ref}, "ok")
	}
}

func TestMCPFileIntakeGrantAtBothEnds(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.intakeOn(t)
	id := w.submit(t, "alice", `{"name":"incoming"}`).ID
	w.newWorkItem(t)
	d := e.delegateIssues(t, "alice", []string{"W.edit_intake"})
	d.rejectPersonal(t, "attach_file", fileInput("WEB-1", "attachment"))
	full := e.delegateIssues(t, "alice", nil)
	_, ctx, approval, token := full.approveAs(t, "attach_file", fileInput("WEB-1", "attachment"))
	w.triage(t, "alice", id, `{"status":"accepted"}`, 200)
	in := identity.HandoffInput{File: &identity.HandoffFile{Name: "small.txt", ContentType: "text/plain", Size: 5}}
	if _, err := full.service.HandoffApproval(ctx, approval, token, in); err == nil {
		t.Fatal("intake approval followed the item after acceptance")
	}
	if len(queryIDs(t, w.pool, "SELECT id FROM file_assets WHERE issue_id=$1", id)) != 0 {
		t.Fatal("orphan preparation")
	}
}
