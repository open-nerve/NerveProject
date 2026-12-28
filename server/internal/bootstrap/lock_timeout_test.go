package bootstrap

import (
	"context"
	"maps"
	"net/http"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// A request that waits too long for its parent's row is told that nerve is
// busy, whichever module it is of. While another transaction holds the row
// of the account, the workspace or the project a request is under, its wait
// ends at database.lock_timeout, a second here, well before the request's
// own deadline: it is answered 503 server_busy, Retry-After 1, and has
// changed nothing. Once the row is let go, the same request is done. Each
// module is given its transactions apart (app_modules.go), so each has a
// write here.
func TestARequestThatWaitsTooLongForItsParentIsBusy(t *testing.T) {
	alone(t, limitsAreShort)
	w := newIssueWorldWith(t, func(cfg *config.Config) { cfg.Database.LockTimeout = time.Second })
	w.changeProject(t, w.web, `{"cycle_view":true,"issue_views_view":true}`)
	item := w.newWorkItem(t) // whose creation notifies bob
	waitForFanouts(t, w.pool)
	const acme = "/api/v0/workspaces/acme"
	web := "/api/v0/projects/" + w.web.String()
	parents := map[string]uuid.UUID{"users": w.ids["bob"], "workspaces": w.acme, "projects": w.web}
	for _, tt := range []struct {
		name, parent           string
		by, method, path, body string
		done                   int
	}{
		{"identity", "users", "bob", http.MethodPatch, "/api/v0/me", `{"first_name":"Bob"}`, http.StatusOK},
		{"workspace", "workspaces", "alice", http.MethodPatch, acme, `{"name":"Acme Inc"}`, http.StatusOK},
		{"project", "projects", "alice", http.MethodPost, web + "/labels", `{"name":"Later"}`, http.StatusCreated},
		{"issue", "projects", "bob", http.MethodPatch, "/api/v0/issues/" + item.String(), `{"name":"Mend"}`, http.StatusOK},
		{"planning", "projects", "bob", http.MethodPost, web + "/cycles", `{"name":"Sprint"}`, http.StatusCreated},
		{"navigation", "projects", "bob", http.MethodPost, web + "/views", `{"name":"Mine"}`, http.StatusCreated},
		{"notification", "users", "bob", http.MethodPost, acme + "/notifications/mark-all-read", `{}`, http.StatusOK},
		{"webhook", "workspaces", "alice", http.MethodPost, hooksOf("acme"), hookBody("https://127.0.0.1/nerve"), http.StatusCreated},
		{"asset", "users", "bob", http.MethodPost, "/api/v0/assets", assetPrepareBody("USER_AVATAR", `{"kind":"user"}`, "bob.png", "image/png", 3), http.StatusCreated},
	} {
		t.Run(tt.name, func(t *testing.T) {
			// The case before ends with a write, whose notifications a job writes
			// after the answer: not between the two readings of the tables.
			waitForFanouts(t, w.pool)
			before := tableRows(t, w.pool, writtenInTheBackground)
			row := holding(t, w.pool, "SELECT 1 FROM "+tt.parent+" WHERE id = $1 FOR UPDATE", parents[tt.parent])
			req := newRequest(t, tt.method, w.base+tt.path, w.tokens[tt.by], []byte(tt.body))
			w.contract.CheckRequest(t, req)
			sent := time.Now()
			a := receiveWithin(t, sendInBackground(req), 4*time.Second, "answer while the parent's row is held")
			if a.err != nil {
				t.Fatal(a.err)
			}
			if took := time.Since(sent); took < time.Second {
				t.Errorf("answered %v after it was sent, before the lock timeout, 1s", took)
			}
			w.wantBusy(t, tt.method+" "+tt.path, req, a.res, a.body)
			release(t, row)
			if after := tableRows(t, w.pool, writtenInTheBackground); !maps.Equal(after, before) {
				t.Errorf("the tables after the busy answer:\n%v\nwant them as they were:\n%v", after, before)
			}
			w.send(t, tt.by, tt.method, tt.path, tt.body, tt.done)
		})
	}
}

// Each wait of a request for a lock has the lock timeout to itself, so one that
// waits several times over can come to its own deadline in a wait that has not
// lasted that long: it is told that nerve is busy all the same. bob's
// deactivation locks both his workspaces in one statement, acme first;
// another transaction lets acme go a second later, and beta's row is held on.
// The request has two seconds and so has each wait.
func TestARequestThatRunsOutOfTimeAmidItsWaitsIsBusy(t *testing.T) {
	alone(t, limitsAreShort)
	w := newDeactivationWorldWith(t, func(cfg *config.Config) {
		cfg.Server.RequestTimeout, cfg.Database.LockTimeout = 2*time.Second, 2*time.Second
	})
	w.clears(t, w.ops, w.lab)
	const path = "/api/v0/me/deactivate"
	waitForFanouts(t, w.pool)
	before := tableRows(t, w.pool, writtenInTheBackground)
	holdsBeta := holding(t, w.pool, "SELECT 1 FROM workspaces WHERE id = $1 FOR UPDATE", w.workspace(t, "beta"))
	holdsAcme := holding(t, w.pool, "SELECT 1 FROM workspaces WHERE id = $1 FOR UPDATE", w.workspace(t, "acme"))
	req := newRequest(t, http.MethodPost, w.base+path, w.tokens["bob"], nil)
	sent := sendInBackground(req)
	pgtest.WaitForStatementLockWaitBehind(t, w.pool, holdsAcme.Conn().PgConn(), 2*time.Second, "LockMemberWorkspaces")
	time.Sleep(time.Second)
	release(t, holdsAcme)
	a := receiveWithin(t, sent, 4*time.Second, "answer while beta's row is held")
	if a.err != nil {
		t.Fatal(a.err)
	}
	issueWorld{contract: w.contract}.wantBusy(t, http.MethodPost+" "+path, req, a.res, a.body)
	release(t, holdsBeta)
	if after := tableRows(t, w.pool, writtenInTheBackground); !maps.Equal(after, before) {
		t.Errorf("the tables after the busy answer:\n%v\nwant them as they were:\n%v", after, before)
	}
	if got := byCommand.deactivate(w, t, "bob"); got != "" {
		t.Errorf("the deactivation again = %q, want it done", got)
	}
}

// When a personal access token was last used is written at best, before the
// request it came with: while another transaction holds the token's row, the
// request waits the lock timeout, half a second, and goes on without it, well
// before its own deadline.
func TestATokenWhoseRowIsHeldStillAuthenticates(t *testing.T) {
	alone(t, limitsAreShort)
	w := newIssueWorldWith(t, func(cfg *config.Config) { cfg.Database.LockTimeout = 500 * time.Millisecond })
	var token struct {
		ID    uuid.UUID
		Token string
	}
	decodeAnswer(t, w.send(t, "bob", http.MethodPost, "/api/v0/me/api-tokens", `{"label":"ci"}`, http.StatusCreated), &token)
	holding(t, w.pool, "SELECT 1 FROM api_tokens WHERE id = $1 FOR UPDATE", token.ID)
	a := receiveWithin(t, sendInBackground(newRequest(t, http.MethodGet, w.base+"/api/v0/me/profile", token.Token, nil)), 4*time.Second,
		"answer while the token's row is held")
	if a.err != nil || a.res.StatusCode != http.StatusOK {
		t.Errorf("with a token whose row is held: %+v, want 200", a)
	}
}

// The requests' transactions and those of the jobs that want the same rows
// have database.lock_timeout; the webhooks' deliveries', the files' cleanup's
// and an administrator's command's have none, and wait as long as they may.
func TestTheLockTimeoutOfEachKindOfTransaction(t *testing.T) {
	t.Parallel()
	pool := openPool(t, pgtest.NewEmptyDatabase(t))
	tx := newTransactions(pool, testDatabaseConfig)
	for _, tt := range []struct {
		name string
		tx   shared.TxManager
		want string
	}{
		{"requests", tx.requests, "4s"}, {"jobs", tx.jobs, "4s"}, {"patient", tx.patient, "0"}, {"snapshots", tx.snapshots, "0"},
		{"a command's", newCommandTx(pool, testDatabaseConfig), "0"},
	} {
		var got string
		if err := tt.tx.WithinTx(pgtest.Soon(t), func(ctx context.Context) error {
			return postgres.DB(ctx, pool).QueryRow(ctx, "SHOW lock_timeout").Scan(&got)
		}); err != nil || got != tt.want {
			t.Errorf("%s: lock_timeout %q, %v; want %q", tt.name, got, err, tt.want)
		}
	}
}

// Every operation that writes lists server_busy itself: its transaction may
// wait too long for a lock (transactions.requests). No read does: it takes no
// lock (transactions.snapshots), and answers it only as any operation can,
// without a connection to be had.
func TestTheWritesMayAnswerServerBusyAndNoReadDoes(t *testing.T) {
	t.Parallel()
	var silent, reads []string
	for _, op := range apitest.Load(t).Operations() {
		switch busy := slices.Contains(op.Problems, "server_busy"); {
		case op.Method == http.MethodGet && busy:
			reads = append(reads, op.ID)
		case op.Method != http.MethodGet && !busy:
			silent = append(silent, op.ID)
		}
	}
	if len(silent) != 0 || len(reads) != 0 {
		t.Errorf("the writes that do not list server_busy = %q, the reads that do = %q; want none", silent, reads)
	}
}
