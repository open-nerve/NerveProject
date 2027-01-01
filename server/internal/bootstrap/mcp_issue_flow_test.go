package bootstrap

import (
	"context"
	"errors"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestMCPWriteThroughProduction(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	token := e.issuedToken(t, w.ids["alice"], w.acme, "nerve.delegate", false)
	call := func(name string, args map[string]any, status string) map[string]any {
		t.Helper()
		a, _, _ := mcpToolHTTP(t, e.router, token, "2026-07-28", name, args)
		if a["status"] != status {
			t.Fatal(name, status, "received", a["status"], a["code"])
		}
		d, _ := a["data"].(map[string]any)
		return d
	}
	create := map[string]any{"project": "WEB", "title": "One write after disconnect", "unassigned": true, "preview": true}
	call("create_issue", create, "previewed")
	delete(create, "preview")
	pending := call("create_issue", create, "prepared")
	op := map[string]any{"operation_ref": pending["operation_ref"]}
	call("get_operation", op, "prepared")
	call("continue_operation", op, "ok")
	call("continue_operation", op, "ok")
	call("get_operation", op, "ok")
	create["request_key"] = "one"
	call("create_issue", create, "ok")
	call("create_issue", create, "ok")
	call("get_operation", map[string]any{"tool": "create_issue", "request_key": "one"}, "ok")
	var n int
	if err := w.pool.QueryRow(t.Context(), "SELECT count(*) FROM issues WHERE project_id=$1 AND name=$2", w.web, create["title"]).Scan(&n); err != nil || n != 2 {
		t.Fatal("creation count", n, err)
	}
}

type receiptFailure struct {
	mcp.OperationStore
	failed bool
}

func (f *receiptFailure) Receipt(ctx context.Context, id uuid.UUID, epoch int64, r mcp.StepReceipt) error {
	if r.Step == 1 && !f.failed {
		f.failed = true
		return errors.New("fault persisting second receipt")
	}
	return f.OperationStore.Receipt(ctx, id, epoch, r)
}

func TestMCPResumeAfterReceiptFailure(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	token := e.issuedToken(t, w.ids["alice"], w.acme, "nerve.delegate", false)
	access, err := e.service.Access(t.Context(), token)
	if err != nil {
		t.Fatal(err)
	}
	ctx := shared.WithActor(t.Context(), access.Actor())
	engine, err := e.composition.operationEngine(ctx, e.service, access)
	if err != nil {
		t.Fatal(err)
	}
	store := &receiptFailure{OperationStore: engine.Store}
	engine.Store = store
	call := func(tool string, args map[string]any, status string) mcp.Answer {
		t.Helper()
		q, err := e.composition.toolQuery(access)
		if err != nil {
			t.Fatal(err)
		}
		q.Tool, q.Args = tool, args
		q, _, ok := q.Bind()
		if !ok {
			t.Fatal("invalid binding", tool)
		}
		a, err := engine.Run(ctx, q)
		if err != nil || a.Status != status {
			t.Fatal(tool, err, a.Status, a.Code)
		}
		return a
	}
	a := call("create_issue", map[string]any{"title": "first", "project": "WEB", "request_key": "first"}, "ok")
	key := a.Data["effects"].([]map[string]any)[0]["key"]
	input := map[string]any{"issue": key, "changes": map[string]any{"title": "second"}, "comment": "confirmed once", "request_key": "second"}
	a = call("update_issue", input, "partial")
	ref := map[string]any{"operation_ref": a.Data["operation_ref"]}
	if !a.Written || a.Data["committed_steps"] != 1 || !store.failed || a.Next == nil || a.Next.Tool != "continue_operation" {
		t.Fatal("incomplete rollback")
	}
	check := func(comments int) {
		t.Helper()
		var title string
		var n int
		if err := w.pool.QueryRow(ctx, "SELECT name,(SELECT count(*) FROM issue_comments WHERE issue_id=i.id) FROM issues i WHERE project_id=$1 AND name='second'", w.web).Scan(&title, &n); err != nil || title != "second" || n != comments {
			t.Fatal("wrong final state", err, n)
		}
	}
	check(0)
	if call("get_operation", ref, "partial").Written || call("update_issue", input, "partial").Written {
		t.Fatal("implicit resumption")
	}
	check(0)
	a = call("continue_operation", ref, "ok")
	if !a.Written || a.Data["committed_steps"] != 2 {
		t.Fatal("missing second receipt")
	}
	if call("continue_operation", ref, "ok").Written || call("update_issue", input, "ok").Written {
		t.Fatal("executed twice")
	}
	check(1)
}
