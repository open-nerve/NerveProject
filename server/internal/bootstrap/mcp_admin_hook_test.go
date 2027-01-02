package bootstrap

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	identityapp "github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

const hookTool = "manage_webhook"
const hookInspect = "inspect_webhook"

func (d delegatedIssues) hookReview(t *testing.T) (context.Context, identityapp.ConnectionSummary, string) {
	t.Helper()
	a, err := d.service.Access(t.Context(), d.token)
	if err != nil {
		t.Fatal("get access", err)
	}
	actor := shared.Actor{UserID: d.user}
	ctx := identityapp.WithBrowser(t.Context(), rand.Text())
	if err = d.world.pool.QueryRow(ctx, "SELECT id FROM auth_sessions WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1", d.user).Scan(&actor.SessionID); err != nil {
		t.Fatal(err)
	}
	ctx = shared.WithActor(ctx, actor)
	item, token, err := d.service.Connection(ctx, a.Grant.ConnectionID)
	if err != nil {
		t.Fatal("get connection", err)
	}
	return ctx, item, token
}

func (d delegatedIssues) hookDestination(t *testing.T, raw, action, hook string) string {
	t.Helper()
	ctx, item, token := d.hookReview(t)
	input := identity.DestinationInput{Action: action, Hook: hook, URL: raw}
	view, err := d.service.PrepareDestination(ctx, item.ID, item.Version, token, input)
	if err != nil || view.Reference == "" || strings.Contains(view.Reference, "127.0.0.1") {
		t.Fatal("destination unavailable", err)
	}
	return view.Reference
}

func expectPrivateHook(t *testing.T, data any) {
	t.Helper()
	raw, err := json.Marshal(data)
	if err != nil {
		t.Fatal("marshal")
	}
	for _, secret := range []string{"NO-DISCLOSE", "127.0.0.1", "nrv_whs_", "request_headers", "response_body", "request_body", "destination_ref"} {
		if strings.Contains(string(raw), secret) {
			t.Fatal("private value appeared in model output")
		}
	}
}

func TestMCPAdminWebhookHandoffExactlyOnce(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	d.setLanguage(t, "zh-CN")
	recv := newReceiver(t, func(received, int) (int, []byte) { return 200, []byte("NO-DISCLOSE") })
	raw := recv.url("/NO-DISCLOSE")
	ref := d.hookDestination(t, raw, "create", "")
	args := planArgs{"action": "create", "destination_ref": ref, "events": []any{"issue"}, "request_key": "new-hook"}
	args["preview"] = true
	expectPrivateHook(t, d.tool(t, hookTool, args, "previewed"))
	delete(args, "preview")
	op, ctx, id, token := d.approveAs(t, hookTool, args, "NO-DISCLOSE", "已排队")
	expectPrivateHook(t, d.tool(t, "get_operation", op, "pending"))
	expectPrivateHook(t, d.tool(t, "continue_operation", op, "pending"))
	var stored uuid.UUID
	for _, action := range []string{"create", "rotate"} {
		if action == "rotate" {
			detail := d.tool(t, "get_operation", op, "ok")
			args = planArgs{"action": "rotate", "hook": detail["hook"], "request_key": "rotation"}
			op, ctx, id, token = d.approveAs(t, hookTool, args, "NO-DISCLOSE", "旧密钥")
		}
		for _, wrong := range []context.Context{
			identityapp.WithBrowser(ctx, rand.Text()), shared.WithActor(ctx, shared.Actor{UserID: d.user, SessionID: uuid.NewV7()}),
			shared.WithActor(ctx, shared.Actor{UserID: d.user, APITokenID: uuid.NewV7()}),
			shared.WithActor(ctx, shared.Actor{UserID: d.user, GrantID: uuid.NewV7()}),
		} {
			if _, err := d.service.HandoffApproval(wrong, id, token, identity.HandoffInput{}); err == nil {
				t.Fatal("non-owner session")
			}
		}
		if _, err := d.service.HandoffApproval(ctx, id, token, identity.HandoffInput{Complete: true}); err == nil {
			t.Fatal("accepted unrelated input")
		}
		if _, err := d.service.HandoffApproval(ctx, id, "wrong", identity.HandoffInput{}); err == nil {
			t.Fatal("invalid decision")
		}
		// Discard the private response at the transport boundary. Every later
		// check uses a receipt, without relying on the secret for recovery.
		if result, err := d.service.HandoffApproval(ctx, id, token, identity.HandoffInput{}); err != nil || !secretPattern.MatchString(result.Secret) {
			t.Fatal("private submission", action, err)
		}
		var before, after string
		if err := e.world.pool.QueryRow(ctx, "SELECT id,xmin::text FROM webhooks WHERE workspace_id=$1 AND deleted_at IS NULL", e.world.acme).Scan(&stored, &before); err != nil {
			t.Fatal(err)
		}
		if result, err := d.service.HandoffApproval(ctx, id, token, identity.HandoffInput{}); err == nil || result.Secret != "" {
			t.Fatal("repeat showed a secret")
		}
		for _, query := range []struct {
			name string
			args planArgs
		}{{"get_operation", op}, {"continue_operation", op}, {hookTool, args}} {
			data := d.tool(t, query.name, query.args, "ok")
			expectPrivateHook(t, data)
			if data["hook"] == nil {
				t.Fatal("missing current subscription")
			}
		}
		var n int
		if err := e.world.pool.QueryRow(ctx, "SELECT count(*) FROM mcp_operation_steps WHERE operation_id=$1 AND committed_at IS NOT NULL AND resource_ids[2]=$2", id, stored).Scan(&n); err != nil || n != 1 {
			t.Fatal("missing single commit")
		}
		if err := e.world.pool.QueryRow(ctx, "SELECT xmin::text FROM webhooks WHERE id=$1", stored).Scan(&after); err != nil || before != after {
			t.Fatal("replayed native write")
		}
	}
}

func TestMCPAdminWebhookAddressAuthority(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	ctx, item, token := d.hookReview(t)
	recv := newReceiver(t, func(received, int) (int, []byte) { return 204, nil })
	good := identity.DestinationInput{Action: "create", URL: recv.url("/NO-DISCLOSE")}
	for _, in := range []identity.DestinationInput{
		{Action: "update", URL: good.URL}, {Action: "create", URL: "http://127.0.0.2/no"},
		{Action: "test", URL: good.URL}, {Action: "create", URL: good.URL, Hook: "other"},
	} {
		if _, err := d.service.PrepareDestination(ctx, item.ID, item.Version, token, in); err == nil {
			t.Fatal("invalid destination accepted")
		}
	}
	if _, err := d.service.PrepareDestination(ctx, item.ID, item.Version+1, token, good); err == nil {
		t.Fatal("wrong version")
	}
	if _, err := d.service.PrepareDestination(ctx, item.ID, item.Version, "invalid", good); err == nil {
		t.Fatal("wrong proof")
	}
	for _, limited := range []delegatedIssues{
		e.delegateIssues(t, "alice", []string{"H.create"}), e.delegateIssues(t, "alice", nil, e.world.web), e.delegateIssues(t, "bob", nil),
	} {
		person, connection, csrf := limited.hookReview(t)
		if _, err := d.service.PrepareDestination(person, connection.ID, connection.Version, csrf, good); err == nil {
			t.Fatal("address permitted outside delegated limit")
		}
	}
}

func (d delegatedIssues) myHook(t *testing.T) string {
	t.Helper()
	data := d.tool(t, hookInspect, planArgs{"action": "list"}, "ok")
	expectPrivateHook(t, data)
	rows, _ := data["items"].([]any)
	if len(rows) != 1 {
		t.Fatal("expected one webhook", len(rows))
	}
	item, _ := rows[0].(planArgs)
	return argText(item, "ref")
}

func TestMCPAdminWebhookTakeoverAndQueue(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	recv := newReceiver(t, func(received, int) (int, []byte) { return 200, []byte("NO-DISCLOSE") })
	wh := w.hookTo(t, "acme", `"issue":true`, recv)
	d := e.delegateIssues(t, "wanda", nil)
	ref := d.myHook(t)
	submit := func(key, status string, args planArgs) planArgs {
		t.Helper()
		args["hook"] = ref
		args["request_key"] = key
		op := d.approved(t, hookTool, args)
		data := d.tool(t, "continue_operation", op, status)
		d.tool(t, hookTool, args, status)
		expectPrivateHook(t, data)
		return data
	}
	submit("noop", "unchanged", planArgs{"action": "update", "events": []any{"issue"}})
	if storedHook(t, w.pool, wh.ID).OwnerID != w.ids["alice"] {
		t.Fatal("unchanged update took ownership")
	}
	before := submit("test-first", "ok", planArgs{"action": "test"})
	if before["delivery_state"] != "queued" {
		t.Fatal("missing queue-only receipt")
	}
	recv.await(t, 1)
	awaitLogs(t, w.pool, wh.ID, 1)
	if storedHook(t, w.pool, wh.ID).OwnerID != w.ids["alice"] {
		t.Fatal("test took ownership")
	}
	if _, err := w.pool.Exec(t.Context(), "UPDATE webhooks SET is_active=false,disabled_reason='failures',consecutive_failures=3,failing_since=now() WHERE id=$1", wh.ID); err != nil {
		t.Fatal(err)
	}
	newAddress := d.hookDestination(t, recv.url("/new-NO-DISCLOSE"), "update", ref)
	submit("take", "ok", planArgs{"action": "update", "events": []any{"issue", "project"}, "active": true, "destination_ref": newAddress})
	row := storedHook(t, w.pool, wh.ID)
	if row.OwnerID != d.user || row.Failures != 0 || row.FailingSince != nil || !row.Active || row.URL != recv.url("/new-NO-DISCLOSE") {
		t.Fatal("wrong takeover or uncleared failure state")
	}
	access := d.tool(t, hookInspect, planArgs{"action": "detail", "hook": ref}, "ok")
	if access["owned_by_me"] != true || access["active"] != true {
		t.Fatal("takeover not reflected")
	}
	expectPrivateHook(t, access)
	logs := func(want int) {
		t.Helper()
		facts := d.tool(t, hookInspect, planArgs{"action": "deliveries", "hook": ref}, "ok")
		expectPrivateHook(t, facts)
		entries, _ := facts["deliveries"].([]any)
		if len(entries) != want {
			t.Fatal("wrong historical ownership", len(entries))
		}
	}
	logs(0)
	submit("test-second", "ok", planArgs{"action": "test"})
	recv.await(t, 2)
	awaitLogs(t, w.pool, wh.ID, 2)
	logs(1)
	d.tool(t, hookTool, planArgs{"action": "update", "hook": ref, "destination_ref": newAddress}, "needs_input")
	submit("delete", "ok", planArgs{"action": "delete"})
	if storedHook(t, w.pool, wh.ID).DeletedAt == nil {
		t.Fatal("not deleted")
	}
	d.tool(t, hookInspect, planArgs{"action": "detail", "hook": ref}, "failed")
}

func TestMCPAdminWebhookStaleAndRevoked(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	recv := newReceiver(t, func(received, int) (int, []byte) { return 204, nil })
	wh := w.hookTo(t, "acme", `"issue":true`, recv)
	d := e.delegateIssues(t, "alice", nil)
	ref := d.myHook(t)
	for _, change := range []string{"target", "disconnect"} {
		op, ctx, id, token := d.approveAs(t, hookTool, planArgs{"hook": ref, "action": "rotate", "request_key": change})
		if change == "target" {
			w.send(t, "alice", "POST", hookRegeneration(wh.ID), "", 200)
		} else {
			caller, item, proof := d.hookReview(t)
			if err := d.service.Disconnect(caller, item.ID, item.Version, proof); err != nil {
				t.Fatal(err)
			}
		}
		before := storedHook(t, w.pool, wh.ID)
		if res, err := d.service.HandoffApproval(ctx, id, token, identity.HandoffInput{}); err == nil || res.Secret != "" {
			t.Fatal("stale rotation released a secret")
		}
		if storedHook(t, w.pool, wh.ID).Text != before.Text {
			t.Fatal("stale plan mutated target")
		}
		if change == "target" {
			d.tool(t, "get_operation", op, "failed")
		}
	}
}

func TestMCPAdminWebhookDisabledAndSeparateBranches(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	e.cfg.Webhook.DeliveryEnabled = false
	e.restart(t)
	w := e.world
	recv := newReceiver(t, func(received, int) (int, []byte) { return 204, nil })
	wh := w.hookTo(t, "acme", `"issue":true`, recv)
	limited := e.delegateIssues(t, "alice", []string{"X.webhook", "H.logs", "H.test"})
	ref := limited.myHook(t)
	limited.rejectPersonal(t, hookTool, planArgs{"action": "delete", "hook": ref})
	limited.rejectPersonal(t, hookTool, planArgs{"action": "test", "hook": ref})
	limited.rejectPersonal(t, hookInspect, planArgs{"action": "deliveries", "hook": ref})
	full := e.delegateIssues(t, "alice", nil)
	full.tool(t, hookTool, planArgs{"action": "test", "hook": full.myHook(t)}, "failed")
	if len(recv.requests())+len(queuedRows(t, w.pool, wh.ID)) != 0 {
		t.Fatal("disabled test enqueued")
	}
}

func TestMCPAdminWebhookCursorAndReceiptRollback(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	recv := newReceiver(t, func(received, int) (int, []byte) { return 200, []byte("NO-DISCLOSE") })
	wh := w.hookTo(t, "acme", `"issue":true`, recv)
	d := e.delegateIssues(t, "alice", nil)
	ref := d.myHook(t)
	q := memberQuery(t, d)
	for n := 1; n <= hookPageSize+1; n++ {
		w.pinged(t, "alice", wh.ID)
		awaitLogs(t, w.pool, wh.ID, n)
	}
	first := d.tool(t, hookInspect, planArgs{"action": "deliveries", "hook": ref}, "ok")
	expectPrivateHook(t, first)
	rows, _ := first["deliveries"].([]any)
	if len(rows) != hookPageSize || first["cursor"] == nil {
		t.Fatal("no log continuation")
	}
	next := d.tool(t, hookInspect, planArgs{"action": "deliveries", "hook": ref, "cursor": first["cursor"]}, "ok")
	expectPrivateHook(t, next)
	rows, _ = next["deliveries"].([]any)
	if len(rows) != 1 || next["cursor"] != nil {
		t.Fatal("wrong second log page")
	}
	wrong := q.Ref("webhook", uuid.Nil(), uuid.NewV7())
	d.tool(t, hookInspect, planArgs{"action": "deliveries", "hook": wrong, "cursor": first["cursor"]}, "needs_input")
	d.tool(t, hookInspect, planArgs{"action": "list", "cursor": first["cursor"]}, "needs_input")
	q.Tool, q.Right, q.Args = hookTool, "H.rotate", planArgs{"action": "rotate", "hook": ref}
	ctx := shared.WithActor(t.Context(), shared.Actor{UserID: d.user, GrantID: q.Grant})
	plan, _, err := d.composition.prepareHookAdmin(ctx, q)
	if err != nil || len(plan.Steps) != 1 {
		t.Fatal("could not prepare rotation")
	}
	stepped := false
	hooks := mcp.NativeHooks{Protect: func(context.Context, mcp.NativeImpact) error { return nil },
		Receipt: func(context.Context, mcp.NativeReceipt) error { stepped = true; return shared.ErrNotVisible }}
	before := storedHook(t, w.pool, wh.ID)
	if _, out, err := d.composition.handoffHook(ctx, plan.Steps[0].Command, hooks); err == nil || !stepped || out.Secret != "" {
		t.Fatal("failed transaction released secret")
	}
	if storedHook(t, w.pool, wh.ID).Text != before.Text {
		t.Fatal("receipt failure did not roll back rotation")
	}
}

func TestMCPAdminWebhookPrivateAddressChange(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	recv := newReceiver(t, func(received, int) (int, []byte) { return 200, nil })
	w.newHook(t, "alice", "acme", hookBody(recv.url("/old-NO-DISCLOSE")))
	d := e.delegateIssues(t, "wanda", nil)
	d.setLanguage(t, "zh-CN")
	ref := d.myHook(t)
	access, err := d.service.Access(t.Context(), d.token)
	if err != nil {
		t.Fatal(err)
	}
	access.Active.Rights = slices.DeleteFunc(slices.Clone(access.Active.Rights), func(key string) bool { return key == "H.update:destination_ref" })
	addr := identity.DestinationInput{Action: "update", Hook: ref, URL: recv.url("/NO-DISCLOSE")}
	if _, err = d.service.Destinations.ValidateDestination(shared.WithActor(t.Context(), access.Actor()), access, addr); err == nil {
		t.Error("address offered without field authority")
	}
	input := planArgs{"action": "update", "hook": ref, "events": []any{}, "destination_ref": d.hookDestination(t, recv.url("/new-NO-DISCLOSE"), "update", ref)}
	input["preview"] = true
	expectPrivateHook(t, d.tool(t, hookTool, input, "previewed"))
	delete(input, "preview")
	op, _, _, _ := d.approveAs(t, hookTool, input, "/old-", "/new-", "接管")
	d.tool(t, "continue_operation", op, "ok")
}
