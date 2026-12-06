package bootstrap

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
)

// Each write of the webhooks takes its workspace's row FOR SHARE first, in
// its transaction, then, but for a creation, the webhook's row FOR UPDATE
// (M8 P2b spec §2.8, §2.11, R11), as bootstrap wires it, in an observed
// world (newObservedIssueWorld), once its start-time jobs have run: alice,
// acme's admin, has a webhook of her own for each write on a webhook in
// each phase, and each write:
//   - Waits for its workspace first: another transaction holds acme's row
//     FOR NO KEY UPDATE, as a change of a role in it or its deletion does.
//     The write waits for that row, and meanwhile holds no lock on the
//     webhook's row: a FOR UPDATE NOWAIT of it succeeds.
//   - Takes the webhook's row after its workspace: another transaction
//     holds the webhook's row FOR UPDATE. The write waits for it, and
//     meanwhile holds acme's row at FOR SHARE, no stronger and no weaker,
//     which it took in its transaction before (lockOn).
//
// A creation has no row to wait for, so it has the first phase alone.
// Once the other transaction ends, the write answers as it would alone.
// Each write in each phase is a subtest, which names it when it fails; the
// first that fails ends the test, as a write left waiting could hold what
// the next one's probes look at.
func TestEachWriteOfAWebhookSharesItsWorkspaceFirst(t *testing.T) {
	w := newObservedIssueWorld(t)
	writes := []struct {
		op, method string
		path       func(uuid.UUID) string
		body       string
		want       int
	}{
		{"createWebhook", http.MethodPost, func(uuid.UUID) string { return hooksOf("acme") }, `{"url":"http://127.0.0.1:9/created"}`, http.StatusCreated},
		{"updateWebhook", http.MethodPatch, hookPath, `{"project":true}`, http.StatusOK},
		{"deleteWebhook", http.MethodDelete, hookPath, "", http.StatusNoContent},
		{"regenerateWebhookSecret", http.MethodPost, hookRegeneration, "", http.StatusOK},
	}
	phases := [2]string{"its workspace first", "its row after its workspace"}
	hooks := map[string]uuid.UUID{}
	for _, write := range writes[1:] {
		for _, phase := range phases {
			url := fmt.Sprintf("http://127.0.0.1:9/%s/%d", write.op, len(hooks))
			hooks[write.op+", "+phase] = w.newHook(t, "alice", "acme", hookBody(url)).ID
		}
	}
	hookLock := "SELECT 1 FROM webhooks WHERE id = $1 FOR UPDATE"
	for _, write := range writes {
		for phase, name := range phases {
			hook, onAWebhook := hooks[write.op+", "+name]
			if !onAWebhook && phase == 1 {
				continue
			}
			if !t.Run(write.op+", "+name, func(t *testing.T) {
				var body []byte
				if write.body != "" {
					body = []byte(write.body)
				}
				req := newRequest(t, write.method, w.base+write.path(hook), w.tokens["alice"], body)
				w.contract.CheckRequest(t, req)
				var other pgx.Tx
				if phase == 0 {
					other = holding(t, w.pool, "SELECT 1 FROM workspaces WHERE id = $1 FOR NO KEY UPDATE", w.acme)
				} else {
					other = holding(t, w.pool, hookLock, hook)
				}
				probe := w.observe(req)
				answered := sendInBackground(req)
				if phase == 0 {
					requestBlocked(t, w.pool, probe, other.Conn().PgConn().PID(), "workspaces")
					if onAWebhook && heldBy(t, w.pool, hookLock, hook) {
						t.Errorf("%s holds the webhook's row while it waits for its workspace", write.op)
					}
				} else {
					requestBlocked(t, w.pool, probe, other.Conn().PgConn().PID(), "webhooks")
					if lock := lockOn(t, w.pool, "workspaces WHERE id = $1", w.acme); lock != "FOR SHARE" {
						t.Errorf("%s holds its workspace %s while it waits for the webhook's row; want FOR SHARE, taken before", write.op, lock)
					}
				}
				if err := other.Rollback(context.Background()); err != nil {
					t.Fatal(err)
				}
				a := receiveWithin(t, answered, 10*time.Second, "the answer to "+write.op)
				if a.err != nil {
					t.Fatal(a.err)
				}
				w.contract.CheckResponse(t, req, a.res)
				if a.res.StatusCode != write.want {
					t.Errorf("%s, %s = %d %s, want %d", write.op, name, a.res.StatusCode, a.body, write.want)
				}
			}) {
				t.FailNow()
			}
		}
	}
}
