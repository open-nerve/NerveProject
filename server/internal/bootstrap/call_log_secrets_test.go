package bootstrap

import (
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// No secret reaches the call log (M8 design 3.8, 9 :364, 10 :391; M8 P3a
// spec §2.9, R1, re-109 m8): the contract's writes that carry one, listed
// by the request's and the answer's properties named like a secret (token,
// secret, password; re-110 o5), are sent, with the addresses that carry
// one: register (a password and an invitation's token), login, refreshTokens
// and logout (refresh tokens), changePassword (both passwords),
// createApiToken (the token), createWorkspaceInvitations and
// updateWorkspaceInvitation (invitation tokens), acceptWorkspaceInvitation
// and declineWorkspaceInvitation (a token in the body), createWebhook and
// regenerateWebhookSecret (the secret), updateWebhook (the address, as
// createWebhook's: a receiver's address often holds a credential, here in
// its query), createAsset (the signed upload address). Writes then come
// with the personal access token and an access token as bearers, and with
// a mark in the body, in the query and in a header of their own. Once the
// marker's row is there, each authenticated write has its row, and no row,
// as JSON, holds any of the values, whole or past its nrv_…_ prefix, nor a
// JWT's signature, nor an address's query.
func TestNoSecretReachesTheCallLog(t *testing.T) {
	dbURL := pgtest.NewDatabase(t)
	base, pool := startApp(t, testConfig(t, dbURL, false), migrations.FS()), openPool(t, dbURL)
	contract := apitest.Load(t)

	type secret struct{ name, value string }
	var secrets []secret
	var logged []string
	// keep adds value as name, and its part past an nrv_…_ prefix.
	keep := func(name, value string) {
		secrets = append(secrets, secret{name, value})
		if rest, ok := strings.CutPrefix(value, "nrv_"); ok {
			_, rest, _ = strings.Cut(rest, "_")
			secrets = append(secrets, secret{name + " past its prefix", rest})
		}
	}
	keepTokens := func(whose string, tokens authTokens) {
		keep(whose+" access token", tokens.AccessToken)
		keep(whose+" refresh token", tokens.RefreshToken)
		if parts := strings.Split(tokens.AccessToken, "."); len(parts) == 3 {
			keep(whose+" access token's signature", parts[2])
		}
	}
	n := 0
	do := func(method, path, token, body string, want int, header ...string) string {
		t.Helper()
		n++
		req := tracedRequest(t, fmt.Sprintf("secret-%02d", n), "k10-test/1.0", method, base+path, token, body)
		for i := 0; i+1 < len(header); i += 2 {
			req.Header.Set(header[i], header[i+1])
		}
		res, out := send(t, req)
		contract.CheckResponse(t, req, res)
		if res.StatusCode != want {
			t.Fatalf("%s %s = %d %s, want %d", method, path, res.StatusCode, out, want)
		}
		if token != "" {
			logged = append(logged, req.Header.Get(httpserver.HeaderRequestID))
		}
		return string(out)
	}
	const password, newPassword = "Tr0ub4dor&3", "N3w-Passw0rd-k10"
	keep("the password", password)
	keep("the new password", newPassword)
	var admin, signedIn, refreshed authTokens
	decodeAnswer(t, do(http.MethodPost, "/api/v0/auth/register", "", `{"email":"admin@example.com","password":"`+password+`"}`, 201), &admin)
	decodeAnswer(t, do(http.MethodPost, "/api/v0/auth/login", "", `{"email":"admin@example.com","password":"`+password+`"}`, 200), &signedIn)
	decodeAnswer(t, do(http.MethodPost, "/api/v0/auth/refresh", "", `{"refresh_token":"`+signedIn.RefreshToken+`"}`, 200), &refreshed)
	do(http.MethodPost, "/api/v0/auth/logout", "", `{"refresh_token":"`+refreshed.RefreshToken+`"}`, 204)
	keepTokens("admin's first", admin)
	keepTokens("admin's second", signedIn)
	keepTokens("admin's refreshed", refreshed)

	do(http.MethodPost, "/api/v0/workspaces", admin.AccessToken, `{"name":"Acme","slug":"acme"}`, 201)
	var invited struct {
		Data []invitationAnswer `json:"data"`
	}
	decodeAnswer(t, do(http.MethodPost, "/api/v0/workspaces/acme/invitations", admin.AccessToken,
		`{"invitations":[{"email":"carol@example.com","role":15},{"email":"dave@example.com","role":15}]}`, 201), &invited)
	if len(invited.Data) != 2 {
		t.Fatalf("inviting carol and dave answers %d invitations, want 2", len(invited.Data))
	}
	carolLink, daveLink := invited.Data[0], invited.Data[1]
	var changed invitationAnswer
	decodeAnswer(t, do(http.MethodPatch, "/api/v0/workspace-invitations/"+carolLink.ID, admin.AccessToken, `{"role":5}`, 200), &changed)
	keep("carol's invitation token", carolLink.Token)
	keep("dave's invitation token", daveLink.Token)
	keep("the changed invitation's token", changed.Token)
	var carol, dave authTokens
	decodeAnswer(t, do(http.MethodPost, "/api/v0/auth/register", "", `{"email":"carol@example.com","password":"`+password+
		`","invitation":{"id":"`+carolLink.ID+`","token":"`+carolLink.Token+`"}}`, 201), &carol)
	do(http.MethodPost, "/api/v0/workspace-invitations/"+carolLink.ID+"/accept", carol.AccessToken, `{"token":"`+carolLink.Token+`"}`, 200)
	decodeAnswer(t, do(http.MethodPost, "/api/v0/auth/register", "", `{"email":"dave@example.com","password":"`+password+`"}`, 201), &dave)
	do(http.MethodPost, "/api/v0/workspace-invitations/"+daveLink.ID+"/decline", dave.AccessToken, `{"token":"`+daveLink.Token+`"}`, 204)
	keepTokens("carol's", carol)
	keepTokens("dave's", dave)

	var token pat
	decodeAnswer(t, do(http.MethodPost, "/api/v0/me/api-tokens", admin.AccessToken, `{"label":"ci"}`, 201), &token)
	keep("the personal access token", token.Token)
	const created, moved = "http://127.0.0.1:9/h?key=hook-key-created-k10", "http://127.0.0.1:9/h?key=hook-key-moved-k10"
	keep("the webhook's first address", created)
	keep("the webhook's second address", moved)
	keep("the first address's key", "hook-key-created-k10")
	keep("the second address's key", "hook-key-moved-k10")
	var hook, regenerated struct {
		ID     string `json:"id"`
		Secret string `json:"secret"`
	}
	decodeAnswer(t, do(http.MethodPost, "/api/v0/workspaces/acme/webhooks", admin.AccessToken, `{"url":"`+created+`"}`, 201), &hook)
	do(http.MethodPatch, "/api/v0/webhooks/"+hook.ID, admin.AccessToken, `{"url":"`+moved+`"}`, 200)
	decodeAnswer(t, do(http.MethodPost, "/api/v0/webhooks/"+hook.ID+"/regenerate-secret", admin.AccessToken, "", 200), &regenerated)
	keep("the webhook's secret", hook.Secret)
	keep("the webhook's regenerated secret", regenerated.Secret)
	var prepared struct {
		Upload struct {
			URL string `json:"url"`
		} `json:"upload"`
	}
	decodeAnswer(t, do(http.MethodPost, "/api/v0/assets", admin.AccessToken,
		`{"purpose":"USER_AVATAR","scope":{"kind":"user"},"name":"a.png","size":3,"content_type":"image/png"}`, 201), &prepared)
	upload, err := url.Parse(prepared.Upload.URL)
	if err != nil || upload.Path == "" {
		t.Fatalf("the upload address %q: %v", prepared.Upload.URL, err)
	}
	keep("the upload address", prepared.Upload.URL)
	if upload.RawQuery != "" {
		keep("the upload address's query", upload.RawQuery)
	}

	do(http.MethodPatch, "/api/v0/me", token.Token, `{"first_name":"Pat"}`, 200)
	do(http.MethodPatch, "/api/v0/me", admin.AccessToken, `{"first_name":"Ada"}`, 200)
	keep("the body's mark", "body-mark-k10")
	keep("the query's mark", "query-mark-k10")
	keep("the header's mark", "header-mark-k10")
	do(http.MethodPatch, "/api/v0/me", admin.AccessToken, `{"first_name":"body-mark-k10"}`, 200)
	do(http.MethodPatch, "/api/v0/me?note=query-mark-k10", admin.AccessToken, `{"first_name":"Bo"}`, 200)
	do(http.MethodPatch, "/api/v0/me", admin.AccessToken, `{"first_name":"Cy"}`, 200, "X-Note", "header-mark-k10")
	do(http.MethodPost, "/api/v0/me/change-password", token.Token, `{"current_password":"`+password+`","new_password":"`+newPassword+`"}`, 204)
	do(http.MethodPatch, "/api/v0/me", token.Token, `{"first_name":"Ed"}`, 200)
	awaitCall(t, pool, logged[len(logged)-1])

	for _, id := range logged {
		if rows := queryCalls(t, pool, "request_id = $1", id); len(rows) != 1 {
			t.Errorf("%s: %d rows, want one", id, len(rows))
		}
	}
	rows, err := pool.Query(pgtest.Soon(t), "SELECT row_to_json(a)::text FROM api_activity_logs a")
	if err != nil {
		t.Fatal(err)
	}
	stored := 0
	for rows.Next() {
		var row string
		if err := rows.Scan(&row); err != nil {
			t.Fatal(err)
		}
		stored++
		for _, s := range secrets {
			if strings.Contains(row, s.value) {
				t.Errorf("a row of the call log holds %s: %s", s.name, row)
			}
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	if stored < len(logged) {
		t.Errorf("the call log has %d rows, want at least the %d authenticated writes'", stored, len(logged))
	}
}

// invitationAnswer is an invitation's id and its link's token, as answered.
type invitationAnswer struct {
	ID    string `json:"id"`
	Token string `json:"token"`
}

// pathParameter is a path parameter of a contract's path: {name}.
var pathParameter = regexp.MustCompile(`\{([^}]+)\}`)

// notASecret is the rule a write's path parameter must meet (re-110 m6):
// the id of a row (token_id is a token's id, not a token), a slug, or an
// emoji's reaction.
func notASecret(name string) bool {
	return name == "id" || strings.HasSuffix(name, "_id") || name == "slug" || name == "reaction"
}

// The path is the one column each operation fills as it likes and the call
// log stores as it came (M8 P3a spec R1, re-110 m6): no write may take a
// secret in its path, for neither the body's list above nor the hook's
// fields would see it. Every path parameter of every write of the contract
// meets notASecret; a new name fails here, naming the operation, until
// someone has looked whether it is a secret, which belongs in the body.
func TestNoWritePathParameterIsASecret(t *testing.T) {
	checked := 0
	for _, op := range apitest.Load(t).Operations() {
		if !slices.Contains(callLogWrites, op.Method) {
			continue
		}
		for _, m := range pathParameter.FindAllStringSubmatch(op.Path, -1) {
			checked++
			if !notASecret(m[1]) {
				t.Errorf("%s (%s) takes {%s} in its path; the call log stores the path as it came: is it a secret?", op.ID, op.Pattern(), m[1])
			}
		}
	}
	if checked == 0 {
		t.Fatal("no write of the contract has a path parameter: the paths were not read")
	}
}
