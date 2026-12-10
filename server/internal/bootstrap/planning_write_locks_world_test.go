package bootstrap

import (
	"errors"
	"fmt"
	"net/http"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// The world and the rows of TestEachPlanningWriteLocksItsProjectFirst
// (planning_write_locks_test.go).

// newPlanningLockWorld is the issue world on the whole app's request probe
// (requestQueries), each request's lock waits its own and no start-time run
// still pending (newIssueWorldOnRequests), the trim interval testIssueConfig's,
// so that no periodic run takes Web's row among the probes; its write gate a
// place a project and no queue, so that a second gated write on a project
// whose place is taken answers server_busy at once (as
// asset_content_races_test.go; M8 P5 spec §2.4); Web's cycles turned on, in
// Shanghai's time zone, and its modules.
func newPlanningLockWorld(t *testing.T) issueWorld {
	t.Helper()
	url := pgtest.NewDatabase(t)
	w := newIssueWorldOnRequests(t, url, openPool(t, url), func(c *config.Config) {
		c.Issue.WriteGate = config.WriteGateConfig{PerProject: 1, MaxQueue: 0, MaxWait: time.Second}
	}, &requestQueries{})
	w.turnCyclesOn(t, w.web)
	w.turnModulesOn(t, w.web)
	return w
}

// sendObserved sends method target with body as the account name, in the
// background, among sent, the request observed (requestQueries.observe), and
// hands over its probe and, once it is answered, its answer.
func (w issueWorld) sendObserved(t *testing.T, sent *sync.WaitGroup, name, method, target, body string) (*requestProbe, <-chan answer) {
	t.Helper()
	req := newRequest(t, method, w.base+target, w.tokens[name], []byte(body))
	w.contract.CheckRequest(t, req)
	probe, answered := w.observe(req), make(chan answer, 1)
	sent.Go(func() { answered <- <-sendInBackground(req) })
	return probe, answered
}

// gatedPlanningWrite is the path of a gated planning write on Web that names
// no row of its own: a cycle's creation.
func gatedPlanningWrite(w issueWorld) string { return "/api/v0/projects/" + w.web.String() + "/cycles" }

// endedCycle is a cycle alice makes in Web through the API, completed on
// Shanghai's day: two days long, ending some 500 days back, no day shared with
// another cycle Web has had, each made later starting two days later.
func (w issueWorld) endedCycle(t *testing.T) uuid.UUID {
	t.Helper()
	var made int
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM cycles WHERE project_id = $1", w.web).Scan(&made); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	return w.newCycle(t, "alice", datesBody(fmt.Sprintf("Ended %d", made), shanghaiDay(t, now, 2*made-500), shanghaiDay(t, now, 2*made-499)))
}

// draftCycleNamed is Web's undeleted cycle named name, a draft alice makes
// through the API the first time it is asked for.
func (w issueWorld) draftCycleNamed(t *testing.T, name string) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	err := w.pool.QueryRow(pgtest.Soon(t), "SELECT id FROM cycles WHERE project_id = $1 AND name = $2 AND deleted_at IS NULL", w.web, name).Scan(&id)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return w.newCycle(t, "alice", fmt.Sprintf(`{"name":%q}`, name))
	case err != nil:
		t.Fatal(err)
	}
	return id
}

// moduleNamedAnew is the body of a new module of a name no other has, of
// status unless it is empty.
func moduleNamedAnew(status string) string {
	if status == "" {
		return fmt.Sprintf(`{"name":"Lock %s"}`, uuid.NewV7())
	}
	return fmt.Sprintf(`{"name":"Lock %s","status":%q}`, uuid.NewV7(), status)
}

// lockModule is a module alice makes in Web through the API
// (moduleNamedAnew).
func (w issueWorld) lockModule(t *testing.T, status string) uuid.UUID {
	t.Helper()
	return w.createModule(t, "alice", moduleNamedAnew(status), http.StatusCreated).ID
}

// lockLink is a link alice adds to a module of hers through the API, its
// crawl ended.
func (w issueWorld) lockLink(t *testing.T) uuid.UUID {
	t.Helper()
	link := w.addLink(t, "alice", w.lockModule(t, ""), `{"url":"http://169.254.169.254/locks"}`, http.StatusCreated)
	w.waitModuleLinkCrawl(t, link)
	return link.ID
}
