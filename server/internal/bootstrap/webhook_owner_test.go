package bootstrap

import (
	"fmt"
	"net/http"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// workspaceMembership is the id of the account name's membership of acme.
func (w issueWorld) workspaceMembership(t *testing.T, name string) uuid.UUID {
	t.Helper()
	return queryIDs(t, w.pool, "SELECT id FROM workspace_members WHERE workspace_id = $1 AND member_id = $2", w.acme, w.ids[name])[0]
}

// silentAndOff checks that the webhook hook was sent nothing by its receiver r, logged nothing, and is off for reason.
func silentAndOff(t *testing.T, w issueWorld, name string, hook uuid.UUID, r *receiver, reason string) {
	t.Helper()
	logs := awaitLogs(t, w.pool, hook, 0)
	if h := storedHook(t, w.pool, hook); len(r.requests()) != 0 || len(logs) != 0 || h.Active || h.Reason == nil || *h.Reason != reason {
		t.Errorf("%s: %d requests, %d rows logged, on %t, reason %v; want none, none, off for %s", name, len(r.requests()), len(logs), h.Active,
			h.Reason, reason)
	}
}

// An owner no longer an admin of the workspace turns his webhook off at its next attempt, which sends nothing (M8
// design 3.6, M8 P2c spec §2.10 step 3, §2.13); an owner without a credential is delivered all the same (M8 design
// 6.3). acme's four webhooks take the work items, each its owner's: wanda's, whom alice then makes a member; olga's,
// made acme's admin, who then leaves acme; walt's, made acme's admin, who then deactivates his account; and alice's,
// whose every session and personal access token is revoked by then: a token of hers changes her password, which signs
// every session out, and revokes itself. bob's change of alice's work item is then no request to the first three, no
// row of their logs, each off for owner_not_admin; it is delivered to alice's, rendered as she reads Web, and logged
// hers.
func TestWebhookAnOwnerNoLongerAnAdminTurnsItOff(t *testing.T) {
	t.Parallel()
	w := oneWorkerWorld(t)
	item := w.newWorkItem(t)
	inWorkspaceOf(t, w.pool, w.web, w.ids["olga"], w.ids["alice"], shared.RoleAdmin)
	w.send(t, "alice", http.MethodPatch, "/api/v0/workspace-members/"+w.workspaceMembership(t, "walt").String(), `{"role":20}`, http.StatusOK)
	receivers, hooks := map[string]*receiver{}, map[string]hookAnswer{}
	for _, name := range []string{"alice", "wanda", "olga", "walt"} {
		receivers[name] = newReceiver(t, answers(http.StatusOK, ""))
		hooks[name] = w.newHook(t, name, "acme", fmt.Sprintf(`{"url":%q,"issue":true}`, receivers[name].url("/"+name)))
	}

	w.send(t, "alice", http.MethodPatch, "/api/v0/workspace-members/"+w.workspaceMembership(t, "wanda").String(), `{"role":15}`, http.StatusOK)
	w.send(t, "olga", http.MethodPost, "/api/v0/workspaces/acme/leave", "", http.StatusNoContent)
	w.send(t, "walt", http.MethodPost, "/api/v0/me/deactivate", "", http.StatusNoContent)
	token := createPAT(t, w.contract, w.base, w.tokens["alice"])
	if status, answer := call(t, w.contract, http.MethodPost, w.base+"/api/v0/me/change-password", token.Token,
		`{"current_password":"Tr0ub4dor&3","new_password":"N3w-Passw0rd!"}`); status != http.StatusNoContent {
		t.Fatalf("alice's change of password = %d %s; want 204", status, answer)
	}
	if status, answer := call(t, w.contract, http.MethodDelete, w.base+"/api/v0/api-tokens/"+token.ID, token.Token, ""); status != http.StatusNoContent {
		t.Fatalf("alice's token revoking itself = %d %s; want 204", status, answer)
	}
	for _, credential := range []string{w.tokens["alice"], token.Token} {
		if status, _ := call(t, w.contract, http.MethodGet, w.base+"/api/v0/me", credential, ""); status != http.StatusUnauthorized {
			t.Fatalf("alice's credential reads /me = %d; want 401, revoked", status)
		}
	}
	w.send(t, "bob", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Renamed by bob"}`, http.StatusOK)
	for _, h := range hooks {
		awaitCompleted(t, w.pool, h.ID)
	}

	for _, name := range []string{"wanda", "olga", "walt"} {
		silentAndOff(t, w, name+"'s", hooks[name].ID, receivers[name], "owner_not_admin")
	}
	events := eventsOf(t, receivers["alice"])
	if len(events) != 1 || events[0].Type != "issue.updated" || dataOf(t, events[0])["name"] != "Renamed by bob" {
		t.Fatalf("alice's receiver was sent %+v; want bob's change of her work item", events)
	}
	if logs := awaitLogs(t, w.pool, hooks["alice"].ID, 1); len(logs) != 1 || logs[0].OwnerID != w.ids["alice"] {
		t.Errorf("alice's webhook logged %+v; want the one request, hers", logs)
	}
	if h := storedHook(t, w.pool, hooks["alice"].ID); !h.Active || h.Reason != nil {
		t.Errorf("alice's webhook on %t, reason %v; want on", h.Active, h.Reason)
	}
	payloadsLeakFree(t, receivers["alice"])
}

// A new signing key leaves a webhook's secret sealed under the old one: its next attempt turns it off for
// secret_unavailable and sends nothing; a new secret turns it on again, and its deliveries go on, signed with that
// secret (M8 design 3.4, K15's half; M8 P2c spec §2.10 step 3, §2.13). alice's webhook of acme taking the work items is
// made by the app signing with testKeyPEM, which then stops; the app restarts on the same database signing with
// another key, and alice signs in again.
func TestWebhookANewSigningKeyTurnsItOffUntilANewSecret(t *testing.T) {
	t.Parallel()
	url := pgtest.NewDatabase(t)
	start := func(keyPEM string) (string, func()) {
		t.Helper()
		cfg := testConfig(t, url, false)
		cfg.Auth.JWT.PrivateKeyFile = writeFile(t, keyPEM)
		return runBuiltAppWithStop(t, buildApp(t, cfg, migrations.FS()))
	}
	before, stop := start(testKeyPEM)
	w := prepareIssueWorld(t, issueWorld{contract: apitest.Load(t), base: before, pool: openPool(t, url), tokens: map[string]string{},
		ids: map[string]uuid.UUID{}})
	item := w.newWorkItem(t)
	r := newReceiver(t, answers(http.StatusOK, ""))
	hook := w.hookTo(t, "acme", `"issue":true`, r)
	stop()
	w.base, _ = start(newKeyPEM(t))
	var session authTokens
	decodeAnswer(t, w.send(t, "", http.MethodPost, "/api/v0/auth/login", `{"email":"alice@example.com","password":"Tr0ub4dor&3"}`, http.StatusOK),
		&session)
	w.tokens["alice"] = session.AccessToken

	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Under the new key"}`, http.StatusOK)
	awaitCompleted(t, w.pool, hook.ID)
	silentAndOff(t, w, "alice's, under the new key", hook.ID, r, "secret_unavailable")

	again := hookOf(t, w.send(t, "alice", http.MethodPost, hookRegeneration(hook.ID), "", http.StatusOK))
	if !again.IsActive || again.DisabledReason != nil || again.Secret == nil {
		t.Fatalf("a new secret answered %+v; want it on again, with its secret", again)
	}
	time.Sleep(insertNotifyGap)
	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"With a new secret"}`, http.StatusOK)
	got := r.await(t, 1)[0]
	verifySignature(t, *again.Secret, got.Header.Get("X-Nerve-Signature"), got.Body)
	awaitCompleted(t, w.pool, hook.ID)
	if events := eventsOf(t, r); len(events) != 1 || dataOf(t, events[0])["name"] != "With a new secret" {
		t.Errorf("sent %+v; want the change made with the new secret alone", events)
	}
	if logs := awaitLogs(t, w.pool, hook.ID, 1); len(logs) != 1 || logs[0].OwnerID != w.ids["alice"] {
		t.Errorf("logged %+v; want the one request, alice's", logs)
	}
	payloadsLeakFree(t, r)
}
