package bootstrap

import (
	"context"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	identityapp "github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func seedInbox(t *testing.T, e *exchangeRig, tab string, n int, project uuid.UUID) {
	t.Helper()
	w := e.world
	sender := "subscribed"
	if tab == "mentions" {
		sender = "mentioned"
	}
	_, err := w.pool.Exec(t.Context(), `INSERT INTO notifications(id,workspace_id,project_id,receiver_id,issue_id,issue_created_by_id,sender,data,event_id,change_seq,created_at,updated_at)
 SELECT uuidv7(),$1,$2,$3,uuidv7(),$3,$4,jsonb_build_object('issue',jsonb_build_object('name','work','identifier','WEB','sequence_id',n),
 'change',jsonb_build_object('field','comment','verb','created')),uuidv7(),0,$5,$5 FROM generate_series(1,$6) n`, w.acme, project, w.ids["alice"], sender, e.clock.Now().Add(-time.Hour), n)
	if err != nil {
		t.Fatal(err)
	}
}

func TestMCPNotificationsScopeAndSingleChange(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	seedInbox(t, e, "all", 2, w.web)
	seedInbox(t, e, "mentions", 1, w.web)
	token := e.issuedToken(t, w.ids["alice"], w.acme, "nerve.delegate", false, w.web)
	call := func(tool string, args map[string]any) map[string]any {
		t.Helper()
		a, _, _ := mcpToolHTTP(t, e.router, token, "2026-07-28", tool, args)
		if a["status"] != "ok" {
			t.Fatal(tool, a["status"], a["code"])
		}
		return a["data"].(map[string]any)
	}
	counts := func(d map[string]any, all int) {
		t.Helper()
		c := d["unread"].(map[string]any)
		if c["all"] != float64(all) || c["mentions"] != float64(1) {
			t.Fatal("notification counts")
		}
	}
	first := call("get_notifications", map[string]any{})
	counts(first, 2)
	rows := first["items"].([]any)
	if len(rows) != 3 || rows[0].(map[string]any)["kind"] != "mentions" {
		t.Fatal("tab merge")
	}
	counts(call("get_notifications", map[string]any{}), 2)
	call("update_notifications", map[string]any{"refs": []any{rows[1].(map[string]any)["ref"]}, "action": "read", "request_key": "only-one"})
	counts(call("get_notifications", map[string]any{}), 1)
}

func TestMCPNotificationPersonalBatchProgress(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	seedInbox(t, e, "all", 1001, w.web)
	seedInbox(t, e, "mentions", 3, w.web)
	token := e.issuedToken(t, w.ids["alice"], w.acme, "nerve.delegate", false)
	a, _, _ := mcpToolHTTP(t, e.router, token, "2026-07-28", "update_notifications", map[string]any{"action": "read", "explicit_all": true, "kind": "both", "request_key": "both"})
	if a["status"] != "approval_required" {
		t.Fatal("no personal decision", a["status"], a["code"])
	}
	if n := queryInboxEffect(t, e); n != 0 {
		t.Fatal("early effects", n)
	}
	ctx, id, key := approveNotificationIntent(t, e, a)
	result, err := e.service.HandoffApproval(ctx, id, key, identity.HandoffInput{})
	if err != nil || result.Status != "ok" || len(result.Notifications) != 2 || result.Notifications[0].Marked != 1001 || result.Notifications[0].Batches != 2 || result.Notifications[1].Marked != 3 || queryInboxEffect(t, e) != 1004 {
		t.Fatal("wrong batch proof", err, result.Status, result.Notifications)
	}
	if _, err = e.service.HandoffApproval(ctx, id, key, identity.HandoffInput{}); err == nil {
		t.Fatal("duplicate handoff")
	}
	view, err := e.service.Approvals(ctx)
	if err != nil || len(view) != 1 || len(view[0].Notifications) != 2 {
		t.Fatal("missing history", err)
	}
	ref := a["data"].(map[string]any)["operation_ref"]
	resultView, _, _ := mcpToolHTTP(t, e.router, token, "2026-07-28", "get_operation", map[string]any{"operation_ref": ref})
	if resultView["status"] != "ok" || resultView["data"].(map[string]any)["notifications"] == nil {
		t.Fatal("missing combined progress", resultView["status"], resultView["code"])
	}
}
func approveNotificationIntent(t *testing.T, e *exchangeRig, a map[string]any) (context.Context, uuid.UUID, string) {
	t.Helper()
	link, _ := a["data"].(map[string]any)["approval_url"].(string)
	id, err := uuid.Parse(strings.TrimPrefix(link, testPublicURL+"/settings/connections#approval="))
	if err != nil {
		t.Fatal("bad approval link")
	}
	actor := shared.Actor{UserID: e.world.ids["alice"]}
	if err := e.world.pool.QueryRow(t.Context(), "SELECT id FROM auth_sessions WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1", actor.UserID).Scan(&actor.SessionID); err != nil {
		t.Fatal(err)
	}
	ctx := identityapp.WithBrowser(shared.WithActor(t.Context(), actor), identityapp.NewLocator())
	row, key, err := e.service.PresentApproval(ctx, id)
	if err != nil || row.Handoff != "notifications" || row.HighRisk {
		t.Fatal("cannot review", err, row.Handoff, row.HighRisk)
	}
	if _, err = e.service.HandoffApproval(ctx, id, key, identity.HandoffInput{}); err == nil {
		t.Fatal("unapproved handoff")
	}
	if err := e.service.DecideApproval(ctx, id, key, true, ""); err != nil {
		t.Fatal(err)
	}
	if _, err = e.service.HandoffApproval(ctx, id, key, identity.HandoffInput{Complete: true}); err == nil {
		t.Fatal("file command entered inbox")
	}
	if _, err = e.service.HandoffApproval(identityapp.WithBrowser(ctx, identityapp.NewLocator()), id, key, identity.HandoffInput{}); err == nil {
		t.Fatal("foreign browser")
	}
	if _, err = e.service.HandoffApproval(ctx, id, key+"x", identity.HandoffInput{}); err == nil {
		t.Fatal("invalid anti-forgery proof")
	}
	return ctx, id, key
}
func queryInboxEffect(t *testing.T, e *exchangeRig) int {
	t.Helper()
	var n int
	if err := e.world.pool.QueryRow(t.Context(), "SELECT count(*) FROM notifications WHERE receiver_id=$1 AND read_at IS NOT NULL", e.world.ids["alice"]).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestMCPNotificationPageBeforeProjection(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	for i := 0; i < 5; i++ {
		seedInbox(t, e, "all", 3, w.web)
		seedInbox(t, e, "mentions", 3, w.web)
	}
	// Rows from a project that is no longer visible, some newer than
	// every in-scope candidate. They must not consume a list slot.
	hidden := createdProjectFrom(t, w.contract, w.base, w.tokens["alice"], "acme", `{"name":"Hidden","identifier":"I","network":0}`)
	seedInbox(t, e, "mentions", 12, hidden)
	seedInbox(t, e, "all", 12, w.web)
	inboxSQL(t, e, "UPDATE notifications SET issue_created_by_id=$1 WHERE project_id=$2 AND sender='subscribed' AND (data->'issue'->>'sequence_id')::int>3", w.ids["bob"], w.web)
	token := e.issuedToken(t, w.ids["alice"], w.acme, "nerve.delegate", false, w.web)
	inboxSQL(t, e, "UPDATE oauth_project_limits SET own_only=true WHERE project_id=$1", w.web)
	access, err := e.service.Access(t.Context(), token)
	if err != nil {
		t.Fatal(err)
	}
	q, err := e.composition.toolQuery(access)
	if err != nil || q.AllProjects || len(q.Projects) != 1 || !q.Projects[0].OwnOnly {
		t.Fatal("test ceiling", err)
	}
	if slices.ContainsFunc(q.Catalog, func(tool mcp.Tool) bool {
		for _, b := range tool.Branches {
			if b.Right == "N.mark_all" {
				return true
			}
		}
		return false
	}) {
		t.Fatal("whole inbox on selected project")
	}
	rows, err := w.pool.Query(t.Context(), "SELECT id FROM notifications WHERE receiver_id=$1 AND issue_created_by_id=$1 AND project_id=$2 ORDER BY created_at DESC,id DESC", w.ids["alice"], w.web)
	if err != nil {
		t.Fatal(err)
	}
	var expected []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		expected = append(expected, id)
	}
	rows.Close()
	if rows.Err() != nil || len(expected) != 33 {
		t.Fatal("sample count", rows.Err(), len(expected))
	}
	args := map[string]any{"kind": "both", "read": false}
	var seen []uuid.UUID
	for i := 0; i < 40; i++ {
		page, _, _ := mcpToolHTTP(t, e.router, token, "2026-07-28", "get_notifications", args)
		if page["status"] != "ok" {
			t.Fatal("inbox", i, page["code"])
		}
		data := page["data"].(map[string]any)
		count := data["unread"].(map[string]any)
		if count["all"] != float64(18) || count["mentions"] != float64(15) {
			t.Fatal("unauthorized count")
		}
		for _, raw := range data["items"].([]any) {
			project, id, ok := q.Resolve("notification", raw.(map[string]any)["ref"].(string))
			if !ok || project != w.web {
				t.Fatal("invalid notification ref")
			}
			seen = append(seen, id)
		}
		if !slices.Equal(seen, expected[:min(len(seen), len(expected))]) {
			t.Fatal("pagination differs from eligible order", i)
		}
		next, ok := page["next"].(map[string]any)
		if !ok {
			break
		}
		args = next["arguments"].(map[string]any)
	}
	if !slices.Equal(seen, expected) || queryInboxEffect(t, e) != 0 {
		t.Fatal("dropped, repeated or modified a row", len(seen))
	}
	ctx := shared.WithActor(t.Context(), access.Actor())
	summary := mcp.Answer{Data: map[string]any{}}
	if err := e.composition.briefNotifications(ctx, q, &summary); err != nil || summary.Data["unread_mentions"] != 15 {
		t.Fatal("scoped brief", err)
	}
	delete(q.Projects[0].Keys, "N.inbox")
	clear(summary.Data)
	if err := e.composition.briefNotifications(ctx, q, &summary); err != nil || len(summary.Data) != 0 {
		t.Fatal("brief without inbox", err)
	}
}

func TestMCPNotificationSkipLockedAndSeparateFilters(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	seedInbox(t, e, "all", 4, w.web)
	seedInbox(t, e, "mentions", 1, w.web)
	inboxSQL(t, e, "UPDATE notifications SET archived_at=$1 WHERE sender='subscribed' AND data->'issue'->>'sequence_id'='1'", e.clock.Now())
	inboxSQL(t, e, "UPDATE notifications SET snoozed_till=$1 WHERE sender='subscribed' AND data->'issue'->>'sequence_id'='2'", e.clock.Now().Add(time.Hour))
	token := e.issuedToken(t, w.ids["alice"], w.acme, "nerve.delegate", false)
	ctx := t.Context()
	tx, err := w.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, "SELECT id FROM notifications WHERE sender='subscribed' AND data->'issue'->>'sequence_id'='3' FOR UPDATE"); err != nil {
		t.Fatal(err)
	}
	for i, kind := range []string{"regular", "archived", "snoozed", "unchanged"} {
		args := map[string]any{"action": "read", "kind": "all", "explicit_all": true, "request_key": "filter-" + kind}
		if i == 1 || i == 2 {
			args[kind] = true
		}
		a, _, _ := mcpToolHTTP(t, e.router, token, "2026-07-28", "update_notifications", args)
		if a["status"] != "approval_required" {
			t.Fatal("plan", kind, a["status"], a["code"])
		}
		person, id, proof := approveNotificationIntent(t, e, a)
		result, err := e.service.HandoffApproval(person, id, proof, identity.HandoffInput{})
		want, remaining, status := 1, 0, "ok"
		if i == 0 || i == 3 {
			remaining = 1
		}
		if i == 3 {
			want, status = 0, "unchanged"
		}
		if err != nil || result.Status != status || len(result.Notifications) != 1 {
			t.Fatal(kind, err, result.Status)
		}
		facts := result.Notifications[0]
		if !facts.Finished || facts.Marked != want || facts.Remaining == nil || *facts.Remaining != remaining {
			t.Fatal("skipped or wrong tab", kind, facts)
		}
	}
	if queryInboxEffect(t, e) != 3 {
		t.Fatal("visible, unlocked ordinary rows only")
	}
}

func TestMCPNotificationBriefSelection(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	second := createdProjectFrom(t, w.contract, w.base, w.tokens["alice"], "acme", `{"name":"Second","identifier":"TWO","network":0}`)
	seedInbox(t, e, "mentions", 7, w.web)
	seedInbox(t, e, "mentions", 2, second)
	token := e.issuedToken(t, w.ids["alice"], w.acme, "nerve.delegate", false)
	a, err := e.service.Access(t.Context(), token)
	if err != nil {
		t.Fatal(err)
	}
	q, err := e.composition.toolQuery(a)
	if err != nil || len(q.Projects) != 2 {
		t.Fatal("sample projects", err)
	}
	q.Right = "R.mine"
	ctx := shared.WithActor(t.Context(), a.Actor())
	for _, sample := range []struct {
		project string
		count   int
	}{{"WEB", 7}, {"TWO", 2}, {"", 9}, {"absent", -1}, {"WEB", -1}} {
		q.Args = map[string]any{}
		if sample.project != "" {
			q.Args["project"] = sample.project
		}
		if sample.count < 0 && sample.project == "WEB" {
			for _, p := range q.Projects {
				if p.ID == w.web {
					delete(p.Keys, "N.inbox")
				}
			}
		}
		answer := mcp.Answer{Data: map[string]any{}}
		if err := e.composition.briefNotifications(ctx, q, &answer); err != nil {
			t.Fatal(err)
		}
		if sample.count < 0 {
			if answer.Data["mentions_omitted"] == nil || answer.Data["unread_mentions"] != nil {
				t.Fatal("missing ceiling")
			}
		} else if answer.Data["unread_mentions"] != sample.count {
			t.Fatal("outside selected project", sample.project)
		}
	}
}
