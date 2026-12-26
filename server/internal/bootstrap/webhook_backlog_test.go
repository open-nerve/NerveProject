package bootstrap

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/clock/clocktest"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// otherWorkspaceLimit is how soon another workspace's delivery arrives once its write is made while chains of
// other workspaces fill what they may hold (M8 design 3.3, M8 P2d spec §2.9, R5): once those chains are known, the
// other's chain is fetched to a worker they leave, within about a tenth of a second and a poll of the webhook queue;
// 3 s is the spec's line, which guards the cap, not that tenth (re-107 m11).
const otherWorkspaceLimit = 3 * time.Second

// deliveredWithin makes write, then fails the test when r was not sent a request more within limit of it; it logs how
// long that took, which the limit was measured by. It first lets River's notice of an insert to the webhook queue
// come again (insertNotifyGap).
func deliveredWithin(t *testing.T, r *receiver, limit time.Duration, what string, write func()) {
	t.Helper()
	time.Sleep(insertNotifyGap)
	n := len(r.requests())
	began := time.Now()
	write()
	took := r.await(t, n+1)[n].At.Sub(began)
	t.Logf("%s delivered %s after it began", what, took)
	if took > limit {
		t.Errorf("%s delivered %s after it began; want within %s", what, took, limit)
	}
}

// betaHook is alice's workspace Beta, its project Ops, a work item of it and a webhook of Beta taking the work items'
// events, its receiver r answering 200.
func (w issueWorld) betaHook(t *testing.T) (ops, item uuid.UUID, r *receiver) {
	t.Helper()
	w.send(t, "alice", http.MethodPost, "/api/v0/workspaces", `{"name":"Beta","slug":"beta"}`, http.StatusCreated)
	ops = createdProject(t, w.contract, w.base, w.tokens["alice"], "beta", "Ops", "OPS")
	item = w.newWorkItemIn(t, ops, `{"name":"There"}`)
	r = newReceiver(t, answers(http.StatusOK, ""))
	w.hookTo(t, "beta", `"issue":true`, r)
	return ops, item, r
}

// drainsOf counts the webhook.drain jobs of the workspace's webhooks, whatever their state.
func drainsOf(t *testing.T, w issueWorld, workspace uuid.UUID) int {
	t.Helper()
	var n int
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM river_job WHERE kind = 'webhook.drain' AND args->>'workspace_id' = $1",
		workspace.String()).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// A workspace's backlog delays only its own webhooks (M8 design 3.3, M8 P2d spec §2.9, R5, R6): acme's five webhooks,
// the test profile's most, each with a black hole for receiver, are due a fresh backlog of 200 deliveries each. Their
// chains are not yet known slow: four take four of the webhook queue's five workers, acme's cap (c, W − 1), and the
// fifth's is refused it. Beta's webhook is then delivered alice's write in Beta and nerve's own write there, an
// auto-archive, each within otherWorkspaceLimit, what a full workspace leaves the others; acme's black holes hold four
// requests still, and River holds one webhook.drain of each of acme's five chains, not one a delivery.
func TestWebhookABacklogDelaysOnlyItsOwnWebhook(t *testing.T) {
	alone(t, timesItself)
	w := newIssueWorld(t)
	item := w.newWorkItem(t)
	ops, there, r := w.betaHook(t)
	hole := newBlackHole(t)
	for n := range 5 {
		hook := w.newHook(t, "alice", "acme", fmt.Sprintf(`{"url":%q,"issue":true}`, hole.url(fmt.Sprintf("/%d", n))))
		seedPending(t, w.pool, hook.ID, item, w.ids["alice"], 200)
	}
	hole.await(t, 4)

	deliveredWithin(t, r, otherWorkspaceLimit, "beta's write", func() {
		w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+there.String(), `{"name":"Delivered"}`, http.StatusOK)
	})
	// nerve's own archiving of a work item of Ops done 40 days before a business moment 20 days ahead, due then; on the
	// real clock, which the app's start-time run reads, it is not due. Its creation is delivered first.
	at := time.Now().Add(20 * 24 * time.Hour).UTC().Truncate(time.Microsecond)
	done := w.newWorkItemIn(t, ops, `{"name":"Old"}`)
	r.await(t, 2)
	if _, err := w.pool.Exec(pgtest.Soon(t), "UPDATE issues SET state_id = $2, updated_at = $3 WHERE id = $1", done,
		stateID(t, w.pool, ops, "Done"), at.Add(-40*24*time.Hour)); err != nil {
		t.Fatal(err)
	}
	if _, err := w.pool.Exec(pgtest.Soon(t), "UPDATE projects SET archive_in = 1 WHERE id = $1", ops); err != nil {
		t.Fatal(err)
	}
	deliveredWithin(t, r, otherWorkspaceLimit, "nerve's auto-archive in beta", func() {
		if n, err := autoArchiveOn(w, clocktest.At(at), appPublisher(t, w)).Execute(pgtest.Soon(t)); err != nil || n != 1 {
			t.Errorf("nerve's archiving = %d, %v; want the work item of Ops alone", n, err)
		}
	})
	if got := r.requests(); len(got) != 3 || got[2].Header.Get("X-Nerve-Event") != "issue.archived" {
		t.Errorf("beta's receiver was sent %d requests; want the write's, the creation's and the archiving's last", len(got))
	}

	hole.mu.Lock()
	held := len(hole.got)
	hole.mu.Unlock()
	if jobs := drainsOf(t, w, w.acme); held != 4 || jobs != 5 {
		t.Errorf("acme's black holes hold %d requests, River %d webhook.drain jobs of acme; want 4, its cap, and 5, one a chain", held, jobs)
	}
	hole.close()
}

// slowReceiver is a receiver on a 127.0.0.1 literal (M8 P2c spec R18) for webhooks of several workspaces, each on a
// path of its own: each path's first request is held firstFor and answered 500, a slow attempt (R5); each later one
// is held until release, or until the request ends, and answered 200. It counts the requests in flight by path.
type slowReceiver struct {
	server  *httptest.Server
	mu      sync.Mutex
	seen    map[string]int
	flying  map[string]int
	release func()
}

func newSlowReceiver(t *testing.T, firstFor time.Duration) *slowReceiver {
	t.Helper()
	held := make(chan struct{})
	var once sync.Once
	s := &slowReceiver{seen: map[string]int{}, flying: map[string]int{}, release: func() { once.Do(func() { close(held) }) }}
	s.server = httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, req *http.Request) {
		s.mu.Lock()
		first := s.seen[req.URL.Path] == 0
		s.seen[req.URL.Path]++
		s.flying[req.URL.Path]++
		s.mu.Unlock()
		defer func() {
			s.mu.Lock()
			s.flying[req.URL.Path]--
			s.mu.Unlock()
		}()
		if first {
			time.Sleep(firstFor)
			rw.WriteHeader(http.StatusInternalServerError)
			return
		}
		select {
		case <-held:
		case <-req.Context().Done():
		}
		rw.WriteHeader(http.StatusOK)
	}))
	t.Cleanup(s.server.Close)
	t.Cleanup(s.release)
	return s
}

// inFlight are the requests the receiver holds now, in all and of the paths that begin with each prefix.
func (s *slowReceiver) inFlight(prefixes ...string) (all int, of []int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	of = make([]int, len(prefixes))
	for path, n := range s.flying {
		all += n
		for i, prefix := range prefixes {
			if strings.HasPrefix(path, prefix) {
				of[i] += n
			}
		}
	}
	return all, of
}

// Slow chains across workspaces leave a worker to the others once they are known slow (M8 design 3.3, M8 P2d spec
// §2.9, R5, re-107 I4, the controller's B; re-108 I1: slow by an attempt's duration): acme and Gamma have three
// webhooks each, each due a backlog of 50, their receiver holding each webhook's first request 1.5 s and answering
// 500, a slow attempt, and every later one until the cells have asserted. First, each of the six is logged once, every
// one now known slow (meanwhile up to five may be in flight: a receiver's first slow attempt takes any free worker, R5
// ①). Then, sampled every 50 ms for a second, exactly W − 1 = 4 requests are in flight, the slow chains' cap of the
// instance, and at most 3 of a workspace, c − 1; Beta's webhook is delivered alice's write there within
// otherWorkspaceLimit, which two workspaces' three slow chains each would deny it, filling the five workers, without
// the instance's cap.
func TestWebhookSlowChainsAcrossWorkspacesLeaveAWorker(t *testing.T) {
	alone(t, timesItself)
	w := newIssueWorld(t)
	_, there, r := w.betaHook(t)
	w.send(t, "alice", http.MethodPost, "/api/v0/workspaces", `{"name":"Gamma","slug":"gamma"}`, http.StatusCreated)
	items := map[string]uuid.UUID{"acme": w.newWorkItem(t),
		"gamma": w.newWorkItemIn(t, createdProject(t, w.contract, w.base, w.tokens["alice"], "gamma", "Lab", "LAB"), `{"name":"Here"}`)}
	slow := newSlowReceiver(t, 1500*time.Millisecond)
	var hooks []uuid.UUID
	for _, slug := range []string{"acme", "gamma"} {
		for n := range 3 {
			hook := w.newHook(t, "alice", slug, fmt.Sprintf(`{"url":%q,"issue":true}`, slow.server.URL+fmt.Sprintf("/%s/%d", slug, n)))
			seedPending(t, w.pool, hook.ID, items[slug], w.ids["alice"], 50)
			hooks = append(hooks, hook.ID)
		}
	}
	for _, hook := range hooks {
		awaitLogs(t, w.pool, hook, 1)
	}
	for deadline := time.Now().Add(5 * time.Second); ; time.Sleep(10 * time.Millisecond) {
		if all, _ := slow.inFlight(); all >= 4 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("fewer than 4 requests in flight 5s after each webhook was logged once")
		}
	}
	var samples []string
	for range 20 {
		all, of := slow.inFlight("/acme/", "/gamma/")
		if all != 4 || of[0] > 3 || of[1] > 3 {
			samples = append(samples, fmt.Sprintf("%d (acme %d, gamma %d)", all, of[0], of[1]))
		}
		time.Sleep(50 * time.Millisecond)
	}
	if len(samples) > 0 {
		t.Errorf("in flight once the six are known slow: %s; want 4, W − 1, and at most 3 of a workspace at each sample", samples)
	}
	deliveredWithin(t, r, otherWorkspaceLimit, "beta's write", func() {
		w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+there.String(), `{"name":"Delivered"}`, http.StatusOK)
	})
	slow.release()
}

// A webhook whose chain's head has fallen behind by webhook.disable_after is turned off for its backlog (M8 design
// 3.3, M8 P2d spec §2.9, R9, the owner's A′, re-108 m9): in a world whose webhooks fall behind after 3 s, a webhook of
// acme has a pending row never tried whose event is of a business moment a minute before the test's now, at the head,
// and three more, with no chain. Only once the app has been up 3 s, as a lag runs from the later of the event and the
// process's start, does the webhook's chain start: its webhook is turned off for its backlog, every pending row ends,
// and no request is sent.
func TestWebhookBacklogFallingBehindTurnsItOff(t *testing.T) {
	t.Parallel()
	w := newIssueWorldWith(t, func(c *config.Config) { c.Webhook.DisableAfter = 3 * time.Second })
	up := time.Now()
	item := w.newWorkItem(t)
	r := newReceiver(t, answers(http.StatusOK, ""))
	hook := w.hookTo(t, "acme", `"issue":true`, r)
	now := time.Now()
	insertPending(t, w.pool, hook.ID, item, w.ids["alice"], "issue.updated", now.Add(-time.Minute), now.Add(-time.Second))
	for range 3 {
		insertPending(t, w.pool, hook.ID, item, w.ids["alice"], "issue.updated", now, now)
	}
	time.Sleep(time.Until(up.Add(3 * time.Second)))
	startChain(t, w.pool, hook.ID)

	awaitCompleted(t, w.pool, hook.ID)
	if h := storedHook(t, w.pool, hook.ID); h.Active || h.Reason == nil || *h.Reason != "backlog" || len(r.requests()) != 0 {
		t.Errorf("fallen behind: on %t, reason %v, %d requests; want off for its backlog, its rows ended, none sent", h.Active, h.Reason,
			len(r.requests()))
	}
}
