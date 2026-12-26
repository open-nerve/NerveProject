package bootstrap

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// Each write of the webhooks takes its workspace's row first, in its
// transaction, then, but for a creation, the webhook's row FOR UPDATE (M8
// P2b spec §2.8, §2.11, R11; M8 P2c spec §2.11): a creation takes the
// workspace's row FOR NO KEY UPDATE, so that two run one after the other
// (R23, TestTwoCreationsInAWorkspaceTakeItsRowInTurn), and every other
// write, a test delivery among them, FOR SHARE. As bootstrap wires it, in
// an observed world (newObservedIssueWorld), once its start-time jobs have
// run: alice, acme's admin, has a webhook of her own for each write on a
// webhook in each phase, created just before the write's subtests and
// deleted after them, so that acme never has more than the test profile's
// webhook.max_per_workspace; and each write:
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
	t.Parallel()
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
		{"pingWebhook", http.MethodPost, func(id uuid.UUID) string { return hookPath(id) + "/ping" }, "", http.StatusAccepted},
	}
	phases := [2]string{"its workspace first", "its row after its workspace"}
	hookLock := "SELECT 1 FROM webhooks WHERE id = $1 FOR UPDATE"
	for i, write := range writes {
		hooks := map[string]uuid.UUID{}
		if i > 0 { // a write on a webhook: one of alice's for each phase
			for n, phase := range phases {
				url := fmt.Sprintf("http://127.0.0.1:9/%s/%d", write.op, n)
				hooks[phase] = w.newHook(t, "alice", "acme", hookBody(url)).ID
			}
		}
		for phase, name := range phases {
			hook, onAWebhook := hooks[name]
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
		for _, hook := range hooks {
			if _, err := w.pool.Exec(pgtest.Soon(t), "UPDATE webhooks SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL", hook); err != nil {
				t.Fatal(err)
			}
		}
	}
}

// Two creations in one workspace run one after the other (M8 P2c spec
// §2.11, R23, re-106 I2 (c)): a creation holds its workspace's row FOR NO
// KEY UPDATE from its lock to its commit, so another waits for that row,
// and once it has it counts the webhooks again, the first's among them.
// acme has four webhooks (seedWebhook), one short of the test profile's
// webhook.max_per_workspace, five. alice's first creation is held in its
// transaction after its lock: another transaction has inserted a webhook of
// acme at its URL and not committed, so its insert waits for that one's
// unique key. Her second creation, to another URL, counts four outside the
// lock as well, and then waits for acme's row, which the first holds. Once
// the other transaction rolls back, the first answers 201, and the second,
// counting five under the lock, 409 webhook.limit_reached: acme has five.
func TestTwoCreationsInAWorkspaceTakeItsRowInTurn(t *testing.T) {
	t.Parallel()
	w := newObservedIssueWorld(t)
	alice := w.ids["alice"]
	for range 4 {
		seedWebhook(t, w.pool, w.acme, alice)
	}
	const held = "http://127.0.0.1:9/held"
	other := holding(t, w.pool, `INSERT INTO webhooks (id, workspace_id, url, secret_ciphertext, secret_key_id, owner_id, created_by_id,
			updated_by_id, created_at, updated_at)
		VALUES ($1, $2, $3, decode(repeat('01', 80), 'hex'), decode(repeat('ab', 16), 'hex'), $4, $4, $4, now(), now())`,
		uuid.NewV7(), w.acme, held, alice)
	first := newRequest(t, http.MethodPost, w.base+hooksOf("acme"), w.tokens["alice"], []byte(hookBody(held)))
	second := newRequest(t, http.MethodPost, w.base+hooksOf("acme"), w.tokens["alice"], []byte(hookBody("http://127.0.0.1:9/second")))
	w.contract.CheckRequest(t, first)
	w.contract.CheckRequest(t, second)
	firstProbe, secondProbe := w.observe(first), w.observe(second)
	firstAnswered := sendInBackground(first)
	holder := requestBlocked(t, w.pool, firstProbe, other.Conn().PgConn().PID(), "webhooks")
	secondAnswered := sendInBackground(second)
	requestBlocked(t, w.pool, secondProbe, holder, "workspaces")
	if err := other.Rollback(context.Background()); err != nil {
		t.Fatal(err)
	}
	for _, tt := range []struct {
		req      *http.Request
		answered <-chan answer
		status   int
		code     string
	}{{first, firstAnswered, http.StatusCreated, ""}, {second, secondAnswered, http.StatusConflict, "webhook.limit_reached"}} {
		a := receiveWithin(t, tt.answered, 10*time.Second, "the answer to a creation")
		if a.err != nil {
			t.Fatal(a.err)
		}
		w.contract.CheckResponse(t, tt.req, a.res)
		if a.res.StatusCode != tt.status || (tt.code != "" && refusalOf(t, a.body, false) != tt.code) {
			t.Errorf("a creation = %d %s; want %d %s", a.res.StatusCode, a.body, tt.status, tt.code)
		}
	}
	if n := hooksIn(t, w.pool, w.acme); n != 5 {
		t.Errorf("acme has %d webhooks; want five: the four and the first creation's", n)
	}
}
