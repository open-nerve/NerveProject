package bootstrap

import (
	"context"
	"net/http"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// holdingSigned holds every row the signed reads sign f by, the account of
// who, the workspace, the project, the invitation and the files, under lock
// in one transaction, as a write that takes long does.
func holdingSigned(t *testing.T, w issueWorld, f signedFiles, who, lock string) pgx.Tx {
	t.Helper()
	held := holding(t, w.pool, "SELECT 1")
	for table, ids := range map[string][]uuid.UUID{"users": {w.ids[who]}, "workspaces": {w.acme}, "projects": {w.web},
		"workspace_member_invites": {f.link.id}, "file_assets": {f.avatar, f.logo, f.cover, f.attachment}} {
		if _, err := held.Exec(pgtest.Soon(t), "SELECT 1 FROM "+table+" WHERE id = ANY ($1) ORDER BY id "+lock, ids); err != nil {
			t.Fatal(err)
		}
	}
	return held
}

// A read whose answer carries signed URLs waits for no write: while a
// transaction holds every row it signs by, FOR UPDATE, the strongest lock
// there is, it answers what it shows, signed.
func TestTheSignedReadsWaitForNoWrite(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	f := newSignedFiles(t, w, "alice")
	waitForFanouts(t, w.pool)
	holdingSigned(t, w, f, "alice", "FOR UPDATE")
	for _, read := range w.signedReads(f, "alice") {
		t.Run(read.name, func(t *testing.T) {
			body := w.send(t, read.by, http.MethodGet, read.path, "", http.StatusOK)
			if len(signedContents(t, w, []byte(body))) == 0 {
				t.Errorf("signed nothing: %s", body)
			}
		})
	}
}

// Nor do they keep the pool's connections from the other requests. While a
// write holds alice's account, acme, Web and the files, under the lock the
// writes take of a row they change, thirty lists of acme's projects and
// thirty reads of her own account arrive at once, on a pool of ten
// connections: a read that waited for one of the rows would keep its
// connection as long as the row is held. All sixty are answered, and so are
// what bob asks meanwhile, a read of a work item and a write to another
// project; then the pool has every connection back, the rows still held.
func TestTheSignedReadsLeaveThePoolToTheOthers(t *testing.T) {
	t.Parallel()
	// A run of the trim, one in two seconds in the other observed worlds, would
	// wait for Web's row with a connection of the pool.
	w := newPoolWorld(t, func(cfg *config.Config) { cfg.Issue.TrimVersionsInterval = time.Hour })
	f := newSignedFiles(t, w, "alice")
	ops := createdProject(t, w.contract, w.base, w.tokens["bob"], "acme", "Ops", "OPS")
	waitForFanouts(t, w.pool)
	held := holdingSigned(t, w, f, "alice", "FOR NO KEY UPDATE")

	answers := make([]reply, 60)
	var burst sync.WaitGroup
	for i := range answers {
		path := []string{acmePath + "/projects", "/api/v0/me"}[i%2]
		burst.Go(func() { answers[i] = w.replyTo(http.MethodGet, path, "") })
	}
	w.send(t, "bob", http.MethodGet, "/api/v0/issues/"+f.item.String(), "", http.StatusOK)
	w.send(t, "bob", http.MethodPost, "/api/v0/projects/"+ops.String()+"/issues", `{"name":"Fix"}`, http.StatusCreated)
	burst.Wait()
	refused := map[string]int{}
	for _, r := range answers {
		if r.status != http.StatusOK {
			refused[r.String()]++
		}
	}
	if len(refused) > 0 {
		t.Errorf("of sixty reads while the rows were held, answered other than 200: %v", refused)
	}
	requestEventually(t, "the pool's connections back while the rows are held", func(context.Context) bool {
		return w.requests.appPool.Stat().AcquiredConns() == 0
	})
	release(t, held)
}
