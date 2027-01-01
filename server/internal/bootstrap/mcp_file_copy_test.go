package bootstrap

import (
	"context"
	"net/url"
	"testing"
	"time"
	"uuid"

	assetdomain "github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestMCPFileCopyExactlyOneTarget(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	item, dest := w.newWorkItem(t), w.newWorkItem(t)
	uploadedAssetHTTP(t, w, "alice", "ISSUE_ATTACHMENT", attachmentScope("issue", item), "small.txt", "text/plain", []byte("hello"))
	d := e.delegateIssues(t, "alice", nil)
	source := d.tool(t, "get_files", map[string]any{"parent": "WEB-1", "include": "metadata"}, "ok")
	file := source["files"].([]any)[0].(map[string]any)["file_ref"]
	plan := d.approved(t, "manage_file", map[string]any{"action": "copy", "file": file, "destination": "WEB-2", "request_key": "copy-once"})
	d.tool(t, "continue_operation", plan, "ok")
	d.tool(t, "continue_operation", plan, "ok")
	out := d.tool(t, "get_files", map[string]any{"parent": "WEB-2", "include": "metadata"}, "ok")
	if len(out["files"].([]any)) != 1 || attachmentActivityCount(t, w, dest) != 1 {
		t.Fatal("copy not bound exactly once")
	}
}

type copyLostFinish struct{ mcp.OperationStore }

func (copyLostFinish) Finish(context.Context, uuid.UUID, int64, string, time.Time) error {
	return context.Canceled
}

// Lose the worker before seal, after seal, or between publication and
// settlement. Relinquish its lease while the original process is still alive.
func TestMCPFileCopyLeaseFence(t *testing.T) {
	t.Parallel()
	for _, point := range []string{"reserved", "sealed", "published", "revoked", "receipt-rollback", "changed-source", "failed-draft"} {
		t.Run(point, func(t *testing.T) {
			t.Parallel()
			e := newExchangeRig(t)
			w, c := e.world, e.composition
			source, dest := w.newWorkItem(t), w.newWorkItem(t)
			file := uploadedAssetHTTP(t, w, "alice", "ISSUE_ATTACHMENT", attachmentScope("issue", source), "small.txt", "text/plain", []byte("hello"))
			d := e.delegateIssues(t, "alice", nil)
			rows := d.tool(t, "get_files", map[string]any{"parent": "WEB-1", "include": "metadata"}, "ok")
			ref := rows["files"].([]any)[0].(map[string]any)["file_ref"]
			var destination any = "WEB-2"
			if point == "failed-draft" {
				dest = w.draftIn(t, `{"name":"Publish after compensation"}`).ID
				destination = draftCommand(t, d, "get")["draft"]
			}
			args, _, id, _ := d.approveAs(t, "manage_file", map[string]any{"action": "copy", "file": ref, "destination": destination, "request_key": "lost-worker"})
			active, err := e.service.Access(t.Context(), d.token)
			if err != nil {
				t.Fatal(err)
			}
			ctx := shared.WithActor(t.Context(), active.Actor())
			q, err := c.toolQuery(active)
			if err != nil {
				t.Fatal(err)
			}
			q.Tool, q.Args = "continue_operation", args
			q, _, ok := q.Bind()
			if !ok {
				t.Fatal("continue")
			}
			recover := func() {
				t.Helper()
				n, err := mcp.NewOperationRecovery(w.pool, c.tx.jobs, operationAudit(c.audit), mcp.PublicationChecks{Copy: c.asset.CopyPublished, Upload: c.asset.UploadedPublication}).Recover(ctx, e.clock.Now().Add(35*time.Second), 1)
				if err != nil || n != 1 {
					t.Fatal("recover", n, err)
				}
			}
			if point == "receipt-rollback" {
				if _, err := w.pool.Exec(ctx, "ALTER TABLE mcp_operation_steps ADD CONSTRAINT test_copy_reject CHECK(committed_at IS NULL)"); err != nil {
					t.Fatal(err)
				}
			}
			base := c.storage.sealing.Sealer
			attempts := 0
			c.storage.sealing.Sealer = assetSealFunc(func(tx context.Context, src, dst assetdomain.ObjectKey, etag string) (assetdomain.ObjectInfo, error) {
				attempts++
				if _, ok := postgres.Tx(tx); ok {
					t.Fatal("database transaction during external I/O")
				}
				record, err := c.fileLedger().ReservedFile(ctx, id)
				if err != nil || dst.AssetID() != record.TargetID || dst.ObjectID() != record.CandidateID {
					t.Fatal("object was not reserved")
				}
				if point == "failed-draft" {
					return assetdomain.ObjectInfo{}, assetdomain.AssetStorageUnavailable()
				}
				if point == "reserved" {
					recover()
					return assetdomain.ObjectInfo{}, context.Canceled
				}
				saved, err := base.Seal(tx, src, dst, etag)
				if err != nil {
					t.Fatal("seal")
				}
				switch point {
				case "sealed":
					recover()
				case "revoked":
					if e.post("revoke", url.Values{"token": {d.token}, "client_id": {"public"}}, "").Code != 200 {
						t.Fatal("revoke")
					}
				case "changed-source":
					w.send(t, "alice", "DELETE", "/api/v0/assets/"+file.Asset.ID.String(), "", 204)
				}
				return saved, nil
			})
			c.live.asset, err = c.assetModule(c.live.workspace, c.live.project, c.live.issue)
			if err != nil {
				t.Fatal(err)
			}
			engine, err := c.operationEngine(ctx, e.service, active)
			if err != nil {
				t.Fatal(err)
			}
			engine.Store = copyLostFinish{engine.Store}
			_, _ = engine.Run(ctx, q)
			if attempts != 1 {
				t.Fatal("expected one external attempt", attempts)
			}
			if point != "reserved" && point != "sealed" {
				recover()
			}
			want, published := "unknown", 0
			if point == "published" {
				want, published = "ok", 1
			}
			next := "get_operation"
			if published == 1 {
				next = ""
			}
			for _, tool := range []string{"get_operation", "continue_operation"} {
				if point == "revoked" {
					if reply := mcpToolRequest(t, d.router, d.token, "2026-07-28", tool, args); reply.Code != 401 {
						t.Fatal("revoked caller retained access", reply.Code)
					}
					continue
				}
				answer, _, _ := mcpToolHTTP(t, d.router, d.token, "2026-07-28", tool, args)
				recoveryDecision(t, answer, want, next)
			}
			var state string
			var reservations, available, same, withdrawn int
			err = w.pool.QueryRow(ctx, `SELECT o.status,count(*)::int,count(*) FILTER (WHERE f.is_uploaded AND f.bound_at IS NOT NULL)::int,
count(*) FILTER (WHERE f.deleted_at IS NOT NULL AND f.bound_at IS NULL AND NOT f.is_uploaded)::int,
count(*) FILTER (WHERE f.is_uploaded AND f.xmin=s.xmin AND s.code='F.copy')::int
FROM mcp_operations o JOIN mcp_file_reservations r ON r.operation_id=o.id JOIN file_assets f ON f.id=r.target_id JOIN mcp_operation_steps s ON s.operation_id=o.id
WHERE o.id=$1 AND (f.issue_id=$2 OR f.draft_issue_id=$2) GROUP BY o.status`, id, dest).Scan(&state, &reservations, &available, &withdrawn, &same)
			if err != nil || reservations != 1 || available != published || withdrawn != 1-published || same != published || state != want || attempts != 1 {
				t.Fatal("copy evidence", state, reservations, available, same, withdrawn, err)
			}
			if point == "failed-draft" {
				plan := d.approved(t, "manage_drafts", draftCommand(t, d, "publish"))
				d.tool(t, "continue_operation", plan, "ok")
				if len(queryIDs(t, w.pool, "SELECT id FROM draft_issues WHERE id=$1 AND deleted_at IS NULL", dest)) > 0 {
					t.Fatal("failed copy blocked publishing the draft")
				}
			}
		})
	}
}
