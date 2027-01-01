package bootstrap

import (
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// Every write that declares server_busy answers it when its first lock, or its
// first row written, waits too long: it runs in a request's transaction
// (transactions.requests). In a job's it would fail with a 500, and in a
// patient one, or in none, wait until its request's deadline. The declaration
// is held to every write by TestTheWritesMayAnswerServerBusyAndNoReadDoes.
//
// All of nerve's tables are held in EXCLUSIVE mode, which lets every plain
// read through and no row lock and no write. Each operation sends a request the
// permission matrix, or writesOutsideTheMatrix, has it do; as none is done, they
// share a database but for those whose rows are prepared.
func TestEveryWriteThatMayBeBusyRunsInARequestsTransaction(t *testing.T) {
	t.Parallel()
	d := prepareMatrix(t)
	contract := apitest.Load(t)
	rows := map[string]matrixRow{}
	for _, r := range matrixRows() {
		if _, done := r.done(); !r.write || !done {
			continue
		}
		if had, ok := rows[r.op]; !ok || had.ownCopy() && !r.ownCopy() {
			rows[r.op] = r
		}
	}
	// Its own prepare also counts the test delivery made, and none is here.
	ping := rows["pingWebhook"]
	ping.prepare = seedMatrixWebhooks
	rows["pingWebhook"] = ping
	shared := heldApp(t, d, matrixRow{config: browserConfig(t)}, "")
	others := writesOutsideTheMatrix(t, contract, shared)
	handle, cookie := pendingBrowser(t, shared.base, nil)
	for op, req := range browserRequests(others["updateMe"].token, handle) {
		if req.method == http.MethodPost {
			others[op] = req
		}
	}
	for op, req := range approvalRequests(others["updateMe"].token) {
		if req.method == http.MethodPost {
			others[op] = req
		}
	}
	shared.hold(t)
	for _, op := range contract.Operations() {
		if op.Method == http.MethodGet || !slices.Contains(op.Problems, "server_busy") {
			continue
		}
		r, inMatrix := rows[op.ID]
		w, outside := others[op.ID]
		if inMatrix == outside {
			t.Errorf("%s: a request that is done is in the matrix %t, outside it %t; want it in one", op.ID, inMatrix, outside)
			continue
		}
		t.Run(op.ID, func(t *testing.T) {
			t.Parallel()
			app := shared
			if inMatrix {
				c, _ := r.done()
				if r.ownCopy() {
					app = heldApp(t, d, r, c)
					app.hold(t)
				}
				w.token = d.tokens[accountOf(c)]
				w.method, w.path, w.body = r.request(c, d.seeded.in(t))
			}
			sent := time.Now()
			var status int
			var answer string
			if strings.HasPrefix(w.path, "/api/v0/me/con") || strings.HasPrefix(w.path, "/api/v0/me/approvals") {
				status, answer = browserCall(t, contract, app.base, w, cookie, testPublicURL)
			} else {
				status, answer = call(t, contract, w.method, app.base+w.path, w.token, w.body)
			}
			if status != http.StatusServiceUnavailable || problemCode(t, []byte(answer)) != "server_busy" {
				t.Errorf("%s %s while no table lets it write = %d %s after %s; want 503 server_busy", w.method, w.path, status, strings.TrimSpace(answer), time.Since(sent))
			}
		})
	}
}

// done is a column of r whose request is done, the first in the row's order.
func (r matrixRow) done() (caller, bool) {
	for _, c := range r.columnsOf() {
		if r.cells[c].status < http.StatusBadRequest {
			return c, true
		}
	}
	return "", false
}

// ownCopy tells whether r's cells need a database or an app unlike the others'.
func (r matrixRow) ownCopy() bool { return r.prepare != nil || r.config != nil }

// heldWorld is an app on a copy of the matrix's database, and a pool on it.
type heldWorld struct {
	base string
	pool *pgxpool.Pool
}

// heldApp starts an app on a copy prepared for the cell of r at c, once its
// startup jobs are done. Of its limits only the lock timeout ends a wait in it:
// its requests are patient, and its write gate, which answers server_busy too,
// lets them all through.
func heldApp(t *testing.T, d matrixData, r matrixRow, c caller) heldWorld {
	t.Helper()
	url := pgtest.NewDatabaseFrom(t, d.url)
	if r.prepare != nil {
		r.prepare(t, c, d.seeded.in(t), url)
	}
	base := startApp(t, d.config(t, url, func(cfg *config.Config) {
		if r.config != nil {
			r.config(cfg)
		}
		patientRequests(cfg)
		cfg.Database.LockTimeout = 1500 * time.Millisecond
		cfg.Issue.WriteGate.PerProject = 1000
	}), migrations.FS())
	w := heldWorld{base: base, pool: openPool(t, url)}
	return w
}

// hold holds every table but River's and the migrations' until t ends.
func (w heldWorld) hold(t *testing.T) {
	t.Helper()
	var tables string
	if err := w.pool.QueryRow(pgtest.Soon(t), `SELECT string_agg(format('%I', tablename), ', ' ORDER BY tablename) FROM pg_tables
		WHERE schemaname = 'public' AND tablename NOT LIKE 'river%' AND tablename <> 'goose_db_version'`).Scan(&tables); err != nil {
		t.Fatal(err)
	}
	if _, err := holding(t, w.pool, "SELECT 1").Exec(pgtest.Soon(t), "LOCK TABLE "+tables+" IN EXCLUSIVE MODE"); err != nil {
		t.Fatal(err)
	}
}

// heldWrite is a request that is done, but for the tables held.
type heldWrite struct{ method, path, token, body string }

// writesOutsideTheMatrix are the requests of the writes no row of the matrix
// has done: identity's, on the caller's own account, and those of a file whose
// bytes are there. They are an account's of their own, registered, and its files
// uploaded, before the tables are held.
func writesOutsideTheMatrix(t *testing.T, contract *apitest.Contract, w heldWorld) map[string]heldWrite {
	t.Helper()
	const email, password = "busy@example.com", "Tr0ub4dor&3"
	session := registerAccount(t, contract, w.base, email)
	files := issueWorld{base: w.base, contract: contract, tokens: map[string]string{"busy": session.AccessToken}}
	const avatar, scope, name, contentType = "USER_AVATAR", `{"kind":"user"}`, "busy.png", "image/png"
	_, created := call(t, contract, http.MethodPost, w.base+"/api/v0/me/api-tokens", session.AccessToken, `{"label":"old"}`)
	var token struct{ ID uuid.UUID }
	if err := json.Unmarshal([]byte(created), &token); err != nil {
		t.Fatalf("a token of its own: %s: %v", created, err)
	}
	image := assetTestPNG(t)
	confirmed := uploadedAssetHTTP(t, files, "busy", avatar, scope, name, contentType, image)
	waiting := prepareAssetHTTP(t, files, "busy", avatar, scope, name, contentType, len(image))
	putAssetHTTP(t, files, waiting, image, http.StatusNoContent)
	own := func(method, path, body string) heldWrite {
		return heldWrite{method, "/api/v0" + path, session.AccessToken, body}
	}
	return map[string]heldWrite{
		"register":       {http.MethodPost, "/api/v0/auth/register", "", `{"email":"later@example.com","password":"` + password + `"}`},
		"login":          {http.MethodPost, "/api/v0/auth/login", "", `{"email":"` + email + `","password":"` + password + `"}`},
		"refreshTokens":  {http.MethodPost, "/api/v0/auth/refresh", "", `{"refresh_token":"` + session.RefreshToken + `"}`},
		"logout":         {http.MethodPost, "/api/v0/auth/logout", "", `{"refresh_token":"` + session.RefreshToken + `"}`},
		"updateMe":       own(http.MethodPatch, "/me", `{"first_name":"Busy"}`),
		"changePassword": own(http.MethodPost, "/me/change-password", `{"current_password":"`+password+`","new_password":"N3w-Passw0rd!"}`),
		"updateProfile":  own(http.MethodPatch, "/me/profile", `{"theme":"dark"}`),
		"revokeApiToken": own(http.MethodDelete, "/api-tokens/"+token.ID.String(), ""),
		"createApiToken": own(http.MethodPost, "/me/api-tokens", `{"label":"ci"}`),
		"deactivateMe":   own(http.MethodPost, "/me/deactivate", ""),
		"completeAsset":  {http.MethodPost, completeAssetPath(waiting.Asset.ID), session.AccessToken, `{}`},
		"duplicateAsset": {http.MethodPost, duplicateAssetPath(confirmed.Asset.ID), session.AccessToken, `{"purpose":"` + avatar + `","scope":` + scope + `}`},
	}
}
