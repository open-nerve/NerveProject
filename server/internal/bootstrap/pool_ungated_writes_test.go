package bootstrap

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// The writes that enter no write gate, one's recent visits, favorites, views
// and display settings, wait for a project's row with a connection of the
// pool each, and the pool is the others' too: the lock timeout is what gives
// it back. A transaction holds Web's row while alice sends forty such writes
// on Web at once, four times what the pool has. Each is refused, 503
// server_busy, once it has waited the timeout; so a read of a work item of
// Ops, one after another meanwhile, waits for the four rounds they take at
// most, and the pool has every connection back while the row is still held.
// Once it is free each of the four goes through: what held them was the row.
func TestTheWritesOutsideTheGateGiveThePoolBack(t *testing.T) {
	alone(t, timesItself)
	const timeout = 500 * time.Millisecond
	w := newPoolWorld(t, func(cfg *config.Config) { cfg.Database.LockTimeout = timeout })
	w.changeProject(t, w.web, `{"issue_views_view":true}`)
	ops := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Ops", "OPS")
	other := w.newWorkItemIn(t, ops, `{"name":"Fix"}`)
	ofWeb := fmt.Sprintf(`{"entity_type":"project","entity_id":%q}`, w.web)
	writes := []struct{ method, path, body string }{
		{http.MethodPost, "/api/v0/me/recent-visits", ofWeb},
		{http.MethodPost, "/api/v0/workspaces/acme/favorites", ofWeb},
		{http.MethodPost, projectViewsPath(w.web), `{"name":"Mine"}`},
		{http.MethodPatch, "/api/v0/me/projects/" + w.web.String() + "/preferences", `{"sort_order":5}`},
	}

	held := holding(t, w.pool, "SELECT 1 FROM projects WHERE id = $1 FOR UPDATE", w.web)
	answers := make([]reply, 40)
	rounds := len(answers) / int(w.requests.appPool.Config().MaxConns)
	var burst sync.WaitGroup
	for i := range answers {
		write := writes[i%len(writes)]
		burst.Go(func() { answers[i] = w.replyTo(write.method, write.path, write.body) })
	}
	answered := make(chan struct{})
	go func() { burst.Wait(); close(answered) }()
	var reads []reply
	for done := false; !done; {
		select {
		case <-answered:
			done = true
		case <-time.After(20 * time.Millisecond):
			reads = append(reads, w.replyTo(http.MethodGet, "/api/v0/issues/"+other.String(), ""))
		}
	}

	for i, r := range answers {
		if r.String() != "503 server_busy 1" {
			t.Errorf("%s %s while Web's row was held = %v after %v; want 503 server_busy", writes[i%len(writes)].method, writes[i%len(writes)].path, r, r.took)
		}
	}
	for _, r := range reads {
		if r.status != http.StatusOK {
			t.Errorf("a read of a work item answered %v, want 200", r)
		}
	}
	slowest := slices.MaxFunc(reads, func(a, b reply) int { return int(a.took - b.took) }).took
	t.Logf("%d reads, the slowest after %v", len(reads), slowest)
	if slowest > time.Duration(rounds)*timeout+poolReadBound {
		t.Errorf("the slowest read took %v; want the %d rounds of %v the writes wait, and %v, at most", slowest, rounds, timeout, poolReadBound)
	}
	requestEventually(t, "the pool's connections back while Web's row is held", func(context.Context) bool {
		return w.requests.appPool.Stat().AcquiredConns() == 0
	})
	if err := held.Rollback(pgtest.Soon(t)); err != nil {
		t.Fatal(err)
	}
	for _, write := range writes {
		if r := w.replyTo(write.method, write.path, write.body); r.err != nil || r.status >= http.StatusMultipleChoices {
			t.Errorf("%s %s once Web's row was free = %v, want it done", write.method, write.path, r)
		}
	}
}
