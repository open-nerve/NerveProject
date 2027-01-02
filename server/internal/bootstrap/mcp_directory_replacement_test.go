package bootstrap

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	identityapp "github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Two explicit choices under the same scope. These reproduce the observed
// directory sizes and overlap without assuming which boxes a user selected.
const directoryReads = `C.context C.time C.projects C.key C.receipt R.assign R.mention R.member
	R.project R.states R.labels R.features R.cycle_names R.module_names R.mine R.overdue R.blocked
	R.brief_cycle R.search R.list R.profile R.issue R.versions R.intake R.intake_count R.cycle R.module R.files`
const directoryCollaboration = directoryReads + `
	C.resume W.create W.update W.relate W.archive W.unarchive D.add W.link W.edit_link P.link P.edit_link
	W.submit W.edit_intake P.create_cycle P.update_cycle P.create_module P.update_module N.inbox
	N.read_one N.unread N.snooze N.unsnooze N.view_create N.view_update N.favorites N.recent N.preferences N.set_preferences`

const directorySharedTools = `find_issues find_people get_brief get_context get_files get_issue get_operation get_project list_intake plan_overview`
const collaborationTools = directorySharedTools + `
	archive_or_delete_issue continue_operation create_issue discuss_issue display_preferences edit_intake
	get_notifications manage_cycle manage_module manage_web_links organize_shortcuts relate_issues
	save_view submit_intake update_issue update_notifications`

// Use the ordinary interaction and code exchange. targetToken deliberately
// keeps existing connections, whereas this test also replaces an exact version.
func directoryConsent(t *testing.T, e *exchangeRig, actor shared.Actor, name, actions string, version int64) string {
	t.Helper()
	return directoryGrant(t, e, actor, name, actions, version, false).Access
}
func directoryGrant(t *testing.T, e *exchangeRig, actor shared.Actor, name, actions string, version int64, persistent bool) exchangeResponse {
	t.Helper()
	v := url.Values{"client_id": {"public"}, "scope": {"nerve.collaborate"}, "redirect_uri": {exchangeCallback},
		"response_type": {"code"}, "resource": {exchangeResource}, "code_challenge": {exchangeChallenge}, "code_challenge_method": {"S256"}}
	r := httptest.NewRequestWithContext(t.Context(), http.MethodGet, testPublicURL+"/api/oauth/authorize?"+v.Encode(), nil)
	w := httptest.NewRecorder()
	e.router.ServeHTTP(w, r)
	if w.Code != http.StatusSeeOther || len(w.Result().Cookies()) != 1 {
		t.Fatal("start directory consent", w.Code)
	}
	handle := strings.TrimPrefix(w.Header().Get("Location"), testPublicURL+"/settings/connections/authorize#request=")
	ctx := identityapp.WithBrowser(shared.WithActor(t.Context(), actor), w.Result().Cookies()[0].Value)
	view, err := e.service.Present(ctx, handle)
	if err != nil {
		t.Fatal("present directory consent", err)
	}
	c := identity.ConsentChoice{Name: name, Persistent: persistent, WorkspaceID: e.world.acme, Projects: []uuid.UUID{e.world.web}, Snapshot: view.Snapshot, Rights: strings.Fields(actions)}
	if version == 1 {
		c.KeepExisting = len(view.Existing) != 0
	} else {
		for _, current := range view.Existing {
			if current.Name == name && current.Version == version-1 {
				c.ReplaceID, c.ReplaceVersion = &current.ID, &current.Version
			}
		}
		if c.ReplaceID == nil {
			t.Fatal("expected a previous version to replace")
		}
	}
	redirect, err := e.service.Decide(ctx, handle, view.Csrf, true, &c, "")
	if err != nil {
		t.Fatal("decide directory consent", err)
	}
	callback, err := url.Parse(redirect)
	if err != nil || callback.Query().Get("code") == "" {
		t.Fatal("missing directory callback")
	}
	code := exchangeCode{raw: callback.Query().Get("code")}
	pair := readExchange(t, e.post("token", code.form(), ""), 200, "")
	a, err := e.service.Access(t.Context(), pair.Access)
	if err != nil || a.Grant.Version != version || c.ReplaceID != nil && a.Grant.ConnectionID != *c.ReplaceID {
		t.Fatal("wrong connection version")
	}
	return pair
}

// Read the complete wire directory independently of get_context. Verify the
// final short page and compare actual action codes, not just a total count.
func checkDirectoryVersion(t *testing.T, e *exchangeRig, token, version, tools, actions string) (cursor, project string) {
	t.Helper()
	out, _, failed := mcpToolHTTP(t, e.router, token, version, "get_context", nil)
	if failed || out["status"] != "ok" || out["truncated"] != false || out["written"] != false {
		t.Fatal("incomplete context", version)
	}
	data := out["data"].(map[string]any)
	rows := data["projects"].([]any)
	if len(rows) != 1 {
		t.Fatal("expected just the selected project")
	}
	row := rows[0].(map[string]any)
	project, _ = row["ref"].(string)
	var current []string
	for _, a := range row["actions"].([]any) {
		current = append(current, a.(string))
	}
	wantActions := strings.Fields(actions)
	slices.Sort(wantActions)
	slices.Sort(current)
	if project == "" || !slices.Equal(current, wantActions) {
		t.Fatalf("wrong projected actions, got %d, want %d", len(current), len(wantActions))
	}
	want := strings.Fields(tools)
	slices.Sort(want)
	var listed []any
	next := ""
	for len(listed) < len(want) {
		result := mcpResult(t, listingFrame(t, e.router, token, version, next), 200, 0).Result
		if version == "2026-07-28" && (result["cacheScope"] != "private" || result["ttlMs"] != float64(0)) {
			t.Fatal("replaced directory could be cached")
		}
		page := result["tools"].([]any)
		if len(page) != min(12, len(want)-len(listed)) {
			t.Fatal("incorrect directory page size", len(page))
		}
		for _, item := range page {
			name := item.(map[string]any)["name"]
			if name != want[len(listed)] {
				t.Fatal("unexpected tool at directory position", len(listed), name)
			}
			listed = append(listed, name)
		}
		next, _ = result["nextCursor"].(string)
		if (next != "") != (len(listed) < len(want)) {
			t.Fatal("missing or extra directory page")
		}
		if cursor == "" {
			cursor = next
		}
	}
	if !reflect.DeepEqual(listed, data["tools"]) {
		t.Fatal("tools/list disagrees with get_context")
	}
	return cursor, project
}

func TestMCPDirectoryAfterConsentReplacement(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	e.service.Targets = e.service.Targets.(exchangeTargets).ConsentTargets
	a := shared.Actor{UserID: e.world.ids["alice"], SessionID: uuid.NewV7()}
	insertSession(t, e.world.pool, a.SessionID, a.UserID, e.clock.Now().Add(time.Hour))
	const first = directoryReads + " R.views R.run_view"
	// Field effects allow the priority change but are not callable actions.
	const expanded = directoryCollaboration + " W.priority"
	old := directoryConsent(t, e, a, "main", first, 1)
	versions := []string{"2025-11-25", "2026-07-28"}
	var oldProject string
	for _, v := range versions {
		_, oldProject = checkDirectoryVersion(t, e, old, v, directorySharedTools+" use_view", first)
	}
	views := map[string]any{"action": "list", "project": "WEB"}
	if out, _, bad := mcpToolHTTP(t, e.router, old, versions[1], "use_view", views); bad || out["status"] != "ok" {
		t.Fatal("original directory did not permit its listed view action")
	}
	active := directoryConsent(t, e, a, "main", expanded, 2)
	other := directoryConsent(t, e, a, "parallel", expanded, 1)
	var previousCursor string
	for _, v := range versions {
		for _, response := range []*httptest.ResponseRecorder{listingFrame(t, e.router, old, v, ""), mcpToolRequest(t, e.router, old, v, "get_context", nil)} {
			if response.Code != 401 || !strings.HasPrefix(response.Header().Get("WWW-Authenticate"), "Bearer ") {
				t.Fatal("superseded directory did not require authentication")
			}
		}
		cursor, project := checkDirectoryVersion(t, e, active, v, collaborationTools, directoryCollaboration)
		previousCursor = cursor
		mcpResult(t, listingFrame(t, e.router, other, v, cursor), 400, -32602)
		for _, tc := range []struct{ token, ref string }{{active, oldProject}, {other, project}} {
			out, _, bad := mcpToolHTTP(t, e.router, tc.token, v, "get_context", map[string]any{"project": tc.ref})
			if !bad || out["code"] != "not_found" || out["written"] != false || out["data"] != nil {
				t.Fatal("project reference crossed a binding")
			}
		}
		stale := mcpResult(t, mcpToolRequest(t, e.router, active, v, "use_view", views), 400, -32602)
		unknown := mcpResult(t, mcpToolRequest(t, e.router, active, v, "unknown_tool", nil), 400, -32602)
		if !reflect.DeepEqual(stale, unknown) {
			t.Fatal("retired tool disclosed a prior grant")
		}
	}

	// The 11-card grant had no continuation. Replace the 26-card grant with
	// identical rights to isolate the version check from any change of scope.
	e.world.newWorkItemIn(t, e.world.web, `{"name":"Directory revision","priority":"none"}`)
	current := delegatedIssues{e, a.UserID, active}
	pending := current.tool(t, "update_issue", map[string]any{"issue": "WEB-1", "changes": map[string]any{"priority": "high"}}, "prepared")
	op := map[string]any{"operation_ref": pending["operation_ref"]}
	if current.tool(t, "get_operation", op, "prepared")["committed_steps"] != float64(0) {
		t.Fatal("unconfirmed update committed")
	}
	replacement := directoryConsent(t, e, a, "main", expanded, 3)
	v := versions[1]
	mcpResult(t, listingFrame(t, e.router, replacement, v, previousCursor), 400, -32602)
	for _, token := range []string{other, replacement} {
		checkDirectoryVersion(t, e, token, v, collaborationTools, directoryCollaboration)
		for _, tool := range []string{"get_operation", "continue_operation"} {
			out, _, bad := mcpToolHTTP(t, e.router, token, v, tool, op)
			if !bad || out["code"] != "not_found" || out["written"] != false || out["data"] != nil || out["next"] != nil {
				t.Fatal("pending operation crossed a binding", tool)
			}
		}
	}
	after := delegatedIssues{e, a.UserID, replacement}
	if after.tool(t, "get_issue", map[string]any{"issue": "WEB-1"}, "ok")["priority"] != "none" {
		t.Fatal("replacing the authorization applied an unconfirmed change")
	}
}

// A deterministic consumer can copy next.arguments without reconstructing
// the intent. Observe business state independently of both MCP responses.
func TestMCPConfirmedPriorityViaAdvertisedNext(t *testing.T) {
	t.Parallel()
	for _, version := range []string{"2025-11-25", "2026-07-28"} {
		e := newExchangeRig(t)
		w := e.world
		w.newWorkItemIn(t, w.web, `{"name":"Priority example","priority":"none"}`)
		observe := func(want string) {
			t.Helper()
			var actual string
			if err := w.pool.QueryRow(t.Context(), "SELECT priority FROM issues WHERE project_id=$1 AND sequence_id=1", w.web).Scan(&actual); err != nil || actual != want {
				t.Fatalf("%s: priority %q, want %q (%v)", version, actual, want, err)
			}
		}
		args := map[string]any{"issue": "WEB-1", "changes": map[string]any{"priority": "high"}}
		limited := e.delegateIssues(t, "alice", []string{"W.priority"}, w.web)
		mcpResult(t, mcpToolRequest(t, e.router, limited.token, version, "update_issue", args), 400, -32602)
		observe("none")
		session := e.delegateIssues(t, "alice", nil, w.web)
		out, _, bad := mcpToolHTTP(t, e.router, session.token, version, "update_issue", args)
		next, _ := out["next"].(map[string]any)
		tool, _ := next["tool"].(string)
		resume, _ := next["arguments"].(map[string]any)
		if bad || out["status"] != "prepared" || out["written"] != false || tool != "continue_operation" || len(resume) != 1 || resume["operation_ref"] == nil {
			t.Fatal("unconfirmed change lacks an executable continuation", out["code"])
		}
		observe("none")
		for _, first := range []bool{true, false} {
			result, _, failed := mcpToolHTTP(t, e.router, session.token, version, tool, resume)
			if failed || result["status"] != "ok" || result["written"] != first {
				t.Fatal("confirmation or replay reported wrong effect", result["status"], result["written"])
			}
			observe("high")
		}
	}
}

func TestMCPRevokedGrantCannotResumeAfterReconnect(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	e.service.Targets = e.service.Targets.(exchangeTargets).ConsentTargets
	a := shared.Actor{UserID: e.world.ids["alice"], SessionID: uuid.NewV7()}
	insertSession(t, e.world.pool, a.SessionID, a.UserID, e.clock.Now().Add(time.Hour))
	e.world.newWorkItemIn(t, e.world.web, `{"name":"Reconnection test","priority":"none"}`)
	const actions = directoryCollaboration + " W.priority"
	const version = "2026-07-28"
	first := directoryGrant(t, e, a, "original", actions, 1, true)
	if first.Refresh == "" {
		t.Fatal("missing refresh credential")
	}
	before := delegatedIssues{e, a.UserID, first.Access}
	pending := before.tool(t, "update_issue", map[string]any{"issue": "WEB-1", "changes": map[string]any{"priority": "high"}}, "prepared")
	revoke := url.Values{"token": {first.Refresh}, "client_id": {"public"}}
	if res := e.post("revoke", revoke, ""); res.Code != 200 || res.Body.Len() != 0 {
		t.Fatal("revocation failed")
	}
	current := directoryConsent(t, e, a, "replacement", actions, 1)
	if listingFrame(t, e.router, first.Access, version, "").Code != 401 {
		t.Fatal("old access remained valid")
	}
	readExchange(t, e.post("token", refreshForm(first.Refresh), ""), 400, "invalid_grant")
	checkDirectoryVersion(t, e, current, version, collaborationTools, directoryCollaboration)
	out, _, bad := mcpToolHTTP(t, e.router, current, version, "continue_operation", map[string]any{"operation_ref": pending["operation_ref"]})
	if !bad || out["code"] != "not_found" || out["written"] != false {
		t.Fatal("reconnected grant inherited old operation")
	}
	after := delegatedIssues{e, a.UserID, current}
	if after.tool(t, "get_issue", map[string]any{"issue": "WEB-1"}, "ok")["priority"] != "none" {
		t.Fatal("revoked operation took effect")
	}
}
