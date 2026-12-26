package bootstrap

import (
	"maps"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
)

// planningWrite is a write on the planning side as
// TestEachPlanningWriteLocksItsProjectFirst sends it, as issueWrite is one
// on the work-item side: its operation, its method and its path as the
// contract has them; the locks it takes of its workspace's row and its
// project's, and the write gate it enters, project or none; request, the
// path it sends, a path of that pattern (pathOf), to a row made anew for each
// of alice's sends, before any lock is held, with the body it sends; the
// answer it gets; and waits and mode as issueWrite's: the table it waits for
// under its lock before any write of its own, the first it reads there that
// its precheck did not (held ACCESS EXCLUSIVE), or, when it reads none, the
// first it writes (held SHARE), and the lock another transaction holds of it.
type planningWrite struct {
	op, method, path           string
	workspaceLock, projectLock string
	gate                       string
	request                    func(t *testing.T, w issueWorld) (target, body string)
	want                       int
	waits, mode                string
}

// planningWrites are the planning side's writes (M6 design 6, M8 P5 spec
// §2.4), each on Web of the planning world (newPlanningLockWorld). A planning
// write (Locks.run) takes no lock of its workspace, its project's row FOR NO
// KEY UPDATE and the project's write gate; a change of one's own display
// settings on a page (Locks.share), its project's row FOR SHARE and no gate
// (M6 P3b spec R6). A creation reads its table under the lock first (the
// lowest sort order), which its precheck does not; a transfer reads the
// states' groups first; a write on what it names, read by its precheck, writes
// its table first.
var planningWrites = []planningWrite{
	{workspaceLock: "no lock", projectLock: "FOR NO KEY UPDATE", gate: "project", op: "createCycle", method: http.MethodPost,
		path: "/api/v0/projects/{project_id}/cycles", request: func(_ *testing.T, w issueWorld) (string, string) {
			return "/api/v0/projects/" + w.web.String() + "/cycles", `{"name":"Lock"}`
		}, want: http.StatusCreated, waits: "cycles", mode: "ACCESS EXCLUSIVE"},
	{workspaceLock: "no lock", projectLock: "FOR NO KEY UPDATE", gate: "project", op: "updateCycle", method: http.MethodPatch,
		path: "/api/v0/cycles/{cycle_id}", request: func(t *testing.T, w issueWorld) (string, string) {
			return "/api/v0/cycles/" + w.newCycle(t, "alice", `{"name":"Lock"}`).String(), `{"name":"Changed"}`
		}, want: http.StatusOK, waits: "cycles", mode: "SHARE"},
	{workspaceLock: "no lock", projectLock: "FOR NO KEY UPDATE", gate: "project", op: "deleteCycle", method: http.MethodDelete,
		path: "/api/v0/cycles/{cycle_id}", request: func(t *testing.T, w issueWorld) (string, string) {
			return "/api/v0/cycles/" + w.newCycle(t, "alice", `{"name":"Lock"}`).String(), ""
		}, want: http.StatusNoContent, waits: "cycles", mode: "SHARE"},
	{workspaceLock: "no lock", projectLock: "FOR NO KEY UPDATE", gate: "project", op: "archiveCycle", method: http.MethodPost,
		path: "/api/v0/cycles/{cycle_id}/archive", request: func(t *testing.T, w issueWorld) (string, string) {
			return "/api/v0/cycles/" + w.endedCycle(t).String() + "/archive", ""
		}, want: http.StatusOK, waits: "cycles", mode: "SHARE"},
	{workspaceLock: "no lock", projectLock: "FOR NO KEY UPDATE", gate: "project", op: "unarchiveCycle", method: http.MethodPost,
		path: "/api/v0/cycles/{cycle_id}/unarchive", request: func(t *testing.T, w issueWorld) (string, string) {
			cycle := "/api/v0/cycles/" + w.endedCycle(t).String()
			w.send(t, "alice", http.MethodPost, cycle+"/archive", "", http.StatusOK)
			return cycle + "/unarchive", ""
		}, want: http.StatusOK, waits: "cycles", mode: "SHARE"},
	// An ended cycle, whose work items (none) move to Web's draft cycle
	// Destination: under the lock, the states' groups are read before the
	// cycle's freeze writes it (transfer_cycle_issues.go).
	{workspaceLock: "no lock", projectLock: "FOR NO KEY UPDATE", gate: "project", op: "transferCycleIssues", method: http.MethodPost,
		path: "/api/v0/cycles/{cycle_id}/transfer-issues", request: func(t *testing.T, w issueWorld) (string, string) {
			return "/api/v0/cycles/" + w.endedCycle(t).String() + "/transfer-issues", transferBody(w.draftCycleNamed(t, "Destination"))
		}, want: http.StatusOK, waits: "states", mode: "ACCESS EXCLUSIVE"},
	{workspaceLock: "no lock", projectLock: "FOR NO KEY UPDATE", gate: "project", op: "createModule", method: http.MethodPost,
		path: "/api/v0/projects/{project_id}/modules", request: func(_ *testing.T, w issueWorld) (string, string) {
			return "/api/v0/projects/" + w.web.String() + "/modules", moduleNamedAnew("")
		}, want: http.StatusCreated, waits: "modules", mode: "ACCESS EXCLUSIVE"},
	{workspaceLock: "no lock", projectLock: "FOR NO KEY UPDATE", gate: "project", op: "updateModule", method: http.MethodPatch,
		path: "/api/v0/modules/{module_id}", request: func(t *testing.T, w issueWorld) (string, string) {
			return "/api/v0/modules/" + w.lockModule(t, "").String(), `{"description":"Changed"}`
		}, want: http.StatusOK, waits: "modules", mode: "SHARE"},
	{workspaceLock: "no lock", projectLock: "FOR NO KEY UPDATE", gate: "project", op: "deleteModule", method: http.MethodDelete,
		path: "/api/v0/modules/{module_id}", request: func(t *testing.T, w issueWorld) (string, string) {
			return "/api/v0/modules/" + w.lockModule(t, "").String(), ""
		}, want: http.StatusNoContent, waits: "modules", mode: "SHARE"},
	{workspaceLock: "no lock", projectLock: "FOR NO KEY UPDATE", gate: "project", op: "archiveModule", method: http.MethodPost,
		path: "/api/v0/modules/{module_id}/archive", request: func(t *testing.T, w issueWorld) (string, string) {
			return "/api/v0/modules/" + w.lockModule(t, "completed").String() + "/archive", ""
		}, want: http.StatusOK, waits: "modules", mode: "SHARE"},
	{workspaceLock: "no lock", projectLock: "FOR NO KEY UPDATE", gate: "project", op: "unarchiveModule", method: http.MethodPost,
		path: "/api/v0/modules/{module_id}/unarchive", request: func(t *testing.T, w issueWorld) (string, string) {
			module := "/api/v0/modules/" + w.lockModule(t, "completed").String()
			w.send(t, "alice", http.MethodPost, module+"/archive", "", http.StatusOK)
			return module + "/unarchive", ""
		}, want: http.StatusOK, waits: "modules", mode: "SHARE"},
	// A link's write enqueues its crawl in its transaction; the crawl ends
	// before the next hold (checkProjectLocks).
	{workspaceLock: "no lock", projectLock: "FOR NO KEY UPDATE", gate: "project", op: "createModuleLink", method: http.MethodPost,
		path: "/api/v0/modules/{module_id}/links", request: func(t *testing.T, w issueWorld) (string, string) {
			return "/api/v0/modules/" + w.lockModule(t, "").String() + "/links", `{"url":"http://169.254.169.254/locks"}`
		}, want: http.StatusCreated, waits: "module_links", mode: "SHARE"},
	{workspaceLock: "no lock", projectLock: "FOR NO KEY UPDATE", gate: "project", op: "updateModuleLink", method: http.MethodPatch,
		path: "/api/v0/module-links/{module_link_id}", request: func(t *testing.T, w issueWorld) (string, string) {
			return "/api/v0/module-links/" + w.lockLink(t).String(), `{"url":"http://169.254.169.254/changed"}`
		}, want: http.StatusOK, waits: "module_links", mode: "SHARE"},
	{workspaceLock: "no lock", projectLock: "FOR NO KEY UPDATE", gate: "project", op: "deleteModuleLink", method: http.MethodDelete,
		path: "/api/v0/module-links/{module_link_id}", request: func(t *testing.T, w issueWorld) (string, string) {
			return "/api/v0/module-links/" + w.lockLink(t).String(), ""
		}, want: http.StatusNoContent, waits: "module_links", mode: "SHARE"},
	{workspaceLock: "no lock", projectLock: "FOR SHARE", gate: "none", op: "updateCyclePreferences", method: http.MethodPatch,
		path: "/api/v0/me/cycles/{cycle_id}/preferences", request: func(t *testing.T, w issueWorld) (string, string) {
			return "/api/v0/me/cycles/" + w.newCycle(t, "alice", `{"name":"Lock"}`).String() + "/preferences", `{"filters":{"priority":["high"]}}`
		}, want: http.StatusOK, waits: "cycle_user_properties", mode: "SHARE"},
	{workspaceLock: "no lock", projectLock: "FOR SHARE", gate: "none", op: "updateModulePreferences", method: http.MethodPatch,
		path: "/api/v0/me/modules/{module_id}/preferences", request: func(t *testing.T, w issueWorld) (string, string) {
			return "/api/v0/me/modules/" + w.lockModule(t, "").String() + "/preferences", `{"filters":{"priority":["high"]}}`
		}, want: http.StatusOK, waits: "module_user_properties", mode: "SHARE"},
}

// planningTables are the tables a planning write reads or writes in its
// transaction but users, which it reads without a lock and key-shares only
// through its foreign keys: its project's, the memberships its decision
// reads, the states a transfer reads; the planning side's own; and what the
// deletions' and archives' subscribers write in the same transaction, the
// work items' memberships of a cycle or a module, their activity and their
// rows, the favorites of what is gone, and the webhooks the publication reads
// (the world has none, so it writes no delivery; L/t3-lock-census.md).
const planningTables = "workspaces, workspace_members, projects, project_members, states, " +
	"cycles, cycle_user_properties, modules, module_members, module_links, module_user_properties, " +
	"issues, issue_assignees, issue_labels, issue_activities, cycle_issues, module_issues, user_favorites, webhooks"

// Each write on the planning side, as bootstrap wires it, takes its
// project's row as its first lock, FOR NO KEY UPDATE, or FOR SHARE for a
// change of one's own display settings on a page, and its workspace's row no
// more than a foreign key's FOR KEY SHARE; a caller it refuses takes no lock at
// all; a planning write takes its place in the project's write gate, a page's
// display settings none (M6 design 6, P3b spec R6; M8 P5 spec §2.4, R2). Every
// write of the contract tagged planning has its row here (planningWrites),
// which a write without one fails before any database, as a row whose target
// is not a path of its operation fails before it sends. Each write, on Web of
// the planning world (newPlanningLockWorld), its write gate a place a project:
//   - Refused, no lock: another transaction holds every table it reads or
//     writes but users (planningTables) IN EXCLUSIVE MODE, which a row lock
//     and a write wait for and a plain read does not. walt and wanda, who see
//     Web but are none of its members, are answered 403, and olga, who does
//     not see it, 404, while it holds them; no guest, whom a page's display
//     settings let through.
//   - Its project first: alice's write, under the same locks, waits for the
//     projects table, no other.
//   - Its place in the write gate: while it waits there, a second gated write
//     on Web (a cycle's creation) answers server_busy, and it still waits, so
//     the answer is the gate's; or, for a write that enters no gate, that
//     gated write sent first waits for the projects table too, and the write
//     reaches its own wait there, as no server_busy. Once the tables are
//     released, each answers.
//   - Its project's lock, and nothing of the workspace: another transaction
//     holds the table the write waits for under its lock (waits), in its mode
//     (mode). alice's write waits for it before any write of its own: it
//     holds no table's ROW EXCLUSIVE lock (requestWrittenTables), and Web's
//     row at its lock, no weaker and no stronger (requestRowLock), and acme's
//     row not at all (lockOn).
//   - No lock of the workspace that a cascade's waits for: another
//     transaction holds acme's row FOR NO KEY UPDATE, as every cascade over
//     its projects does (M3 design 3.3); alice's write answers meanwhile.
//
// Each wait has a deadline; a write that waited where it may not fails there.
func TestEachPlanningWriteLocksItsProjectFirst(t *testing.T) {
	t.Parallel()
	checkPlanningWriteDirectory(t, apitest.Load(t))
	w := newPlanningLockWorld(t)
	for _, pw := range planningWrites {
		t.Run(pw.op, func(t *testing.T) { pw.checkProjectLocks(t, w) })
	}
}

// checkPlanningWriteDirectory fails, before any database, a row of
// planningWrites that sends another operation than its own, a lock shape
// other than a planning write's or a page's display settings', a table to wait
// for that planningTables does not list or a mode a write does not wait for,
// and a directory that is not the contract's writes tagged planning.
func checkPlanningWriteDirectory(t *testing.T, contract *apitest.Contract) {
	t.Helper()
	tables := strings.Split(planningTables, ", ")
	var ops []string
	for _, row := range planningWrites {
		ops = append(ops, row.op)
		if !slices.ContainsFunc(contract.Operations(), func(o apitest.Operation) bool {
			return o.ID == row.op && o.Method == row.method && o.Path == row.path
		}) {
			t.Fatalf("%s sends %s %s outside its contract", row.op, row.method, row.path)
		}
		if shape := [3]string{row.workspaceLock, row.projectLock, row.gate}; shape != [3]string{"no lock", "FOR NO KEY UPDATE", "project"} &&
			shape != [3]string{"no lock", "FOR SHARE", "none"} {
			t.Fatalf("%s has an invalid declared lock shape: %q", row.op, shape)
		}
		if !slices.Contains(tables, row.waits) || (row.mode != "ACCESS EXCLUSIVE" && row.mode != "SHARE") {
			t.Fatalf("%s waits for %s held %s: not a table of planningTables in a mode a write waits for", row.op, row.waits, row.mode)
		}
	}
	slices.Sort(ops)
	if want := writesOn(contract.Operations(), "planning"); !slices.Equal(ops, want) {
		t.Fatalf("the planning writes here are %q, want every tagged non-GET planning write %q", ops, want)
	}
}

func (pw planningWrite) checkProjectLocks(t *testing.T, w issueWorld) {
	t.Helper()
	// alice's three sends; the callers refused send her first's.
	var targets, bodies []string
	for range 3 {
		target, body := pw.request(t, w)
		if !pathOf(pw.path, target) {
			t.Fatalf("%s's row sends %s %s, not a path of %s", pw.op, pw.method, target, pw.path)
		}
		targets, bodies = append(targets, target), append(bodies, body)
	}
	answers := func(name string, answered <-chan answer, want int) {
		t.Helper()
		a := receiveWithin(t, answered, 10*time.Second, "the answer to "+pw.op+" as "+name)
		if a.err != nil {
			t.Fatal(a.err)
		}
		w.contract.CheckResponse(t, a.res.Request, a.res)
		if a.res.StatusCode != want {
			t.Errorf("%s as %s = %d %s, want %d", pw.op, name, a.res.StatusCode, a.body, want)
		}
		// The crawl a link's write enqueues ends before the next hold.
		if (pw.op == "createModuleLink" || pw.op == "updateModuleLink") && want == pw.want && a.res.StatusCode == want {
			var link moduleLinkAnswer
			decodeAnswer(t, string(a.body), &link)
			w.waitModuleLinkCrawl(t, link)
		}
	}
	// Once the row's holds are released, its cleanup waits for every write it
	// sent, so that a row that fails leaves none running into the next.
	var sent sync.WaitGroup
	t.Cleanup(sent.Wait)
	send := func(name, method, target, body string) (*requestProbe, <-chan answer) {
		return w.sendObserved(t, &sent, name, method, target, body)
	}
	alices := func(n int) (*requestProbe, <-chan answer) { return send("alice", pw.method, targets[n], bodies[n]) }

	tables := lockedTables(t, w.pool, planningTables, "EXCLUSIVE")
	holder := tables.Conn().PgConn().PID()
	for name, want := range map[string]int{"walt": http.StatusForbidden, "wanda": http.StatusForbidden, "olga": http.StatusNotFound} {
		_, answered := send(name, pw.method, targets[0], bodies[0])
		answers(name, answered, want)
	}
	var gated <-chan answer
	if pw.gate == "none" {
		var probe *requestProbe
		probe, gated = send("alice", http.MethodPost, gatedPlanningWrite(w), `{"name":"Gate"}`)
		requestTableBlocked(t, w.pool, probe, holder, "projects")
	}
	probe, answered := alices(0)
	requestTableBlocked(t, w.pool, probe, holder, "projects")
	if pw.gate == "project" {
		_, busy := send("alice", http.MethodPost, gatedPlanningWrite(w), `{"name":"Gate"}`)
		a := receiveWithin(t, busy, 10*time.Second, "a second gated write while "+pw.op+" waits")
		if a.err != nil {
			t.Fatal(a.err)
		}
		w.wantBusy(t, "a second gated write on Web while "+pw.op+" waits", a.res.Request, a.res, a.body)
		requestTableBlocked(t, w.pool, probe, holder, "projects")
	}
	release(t, tables)
	answers("alice", answered, pw.want)
	if gated != nil {
		a := receiveWithin(t, gated, 10*time.Second, "the gated write sent before "+pw.op)
		if a.err != nil {
			t.Fatal(a.err)
		}
		w.contract.CheckResponse(t, a.res.Request, a.res)
		if a.res.StatusCode != http.StatusCreated {
			t.Errorf("the gated write sent before %s = %d %s, want 201", pw.op, a.res.StatusCode, a.body)
		}
	}

	waited := lockedTables(t, w.pool, pw.waits, pw.mode)
	probe, answered = alices(1)
	pid := requestTableBlocked(t, w.pool, probe, waited.Conn().PgConn().PID(), pw.waits)
	if written := requestWrittenTables(t, w.pool, pid); len(written) > 0 {
		t.Errorf("%s has written %q when it waits for %s: what it holds of Web is no longer its lock's alone", pw.op, written, pw.waits)
	}
	if lock := requestRowLock(t, w.pool, w.pool, probe, "projects WHERE id = $1", w.web); lock != pw.projectLock {
		t.Errorf("%s holds Web %s when it waits for %s, not %s", pw.op, lock, pw.waits, pw.projectLock)
	}
	if lock := lockOn(t, w.pool, "workspaces WHERE id = $1", w.acme); lock != pw.workspaceLock {
		t.Errorf("%s holds acme %s when it waits for %s", pw.op, lock, pw.waits)
	}
	release(t, waited)
	answers("alice", answered, pw.want)

	cascade := holding(t, w.pool, "SELECT 1 FROM workspaces WHERE id = $1 FOR NO KEY UPDATE", w.acme)
	_, answered = alices(2)
	answers("alice", answered, pw.want)
	release(t, cascade)
}

// writesOn lists the operations of ops tagged tag, but GET, sorted.
func writesOn(ops []apitest.Operation, tag string) []string {
	var writes []string
	for _, op := range ops {
		if op.Method != http.MethodGet && slices.Contains(op.Tags, tag) {
			writes = append(writes, op.ID)
		}
	}
	return slices.Sorted(slices.Values(writes))
}

// ownLockOrder are the tags whose writes take a lock order of their own, not
// the workspace's row first (writesOnAProject leaves them out), each with the
// operations of its catalog's rows, which a catalog-driven test observes: the
// work-item side's four directories (TestEachIssueWriteLocksItsProjectFirst),
// the planning side's (TestEachPlanningWriteLocksItsProjectFirst) and the
// asset module's (TestEachAssetWriteTakesTheAccessLockOrder). Each is read
// from the rows, never from the contract (M8 P5 spec §2.4, R2).
var ownLockOrder = map[string][]string{
	"issue": slices.Concat(catalogOps(issueWrites, func(r issueWrite) string { return r.op }),
		catalogOps(slices.Concat(draftCRUDWrites, draftPublishWrites), func(r draftWriteLock) string { return r.op }),
		catalogOps(subscriptionWrites, func(r subscriptionWriteLock) string { return r.op })),
	"planning": catalogOps(planningWrites, func(r planningWrite) string { return r.op }),
	"asset":    catalogOps(assetWrites, func(r assetWrite) string { return r.op }),
}

// catalogOps are the operations of a catalog's rows, each row's op.
func catalogOps[R any](rows []R, op func(R) string) []string {
	ops := make([]string, len(rows))
	for i, row := range rows {
		ops[i] = op(row)
	}
	return ops
}

// landsOnAProject reports whether op is a write on a project: an operation
// but GET whose path names a project by its id ({project_id}), or that has a
// row among rows with a column of the project level (a column of a project
// table, projectTables, that is no column of the workspace level). The second
// takes in a write on a project addressed by a row under it (P5b's
// /project-members/{project_member_id}, P7a's /states/{state_id}, P7b's
// /labels/{label_id}, M7 P3b's /views/{view_id}) whose row names a project
// table's columns; a column set of a row's own counts only once it is listed in
// projectTables, so a new table of the project level goes there, one of the
// workspace level in workspaceLevelTables, and neither into matrixTables alone
// (TestEachMatrixTableIsOfOneLevel); not a workspace's write that the only
// admin's table asks (leaveWorkspace).
func landsOnAProject(op apitest.Operation, rows []matrixRow) bool {
	ofTheProjectLevel := func(c caller) bool {
		return !slices.Contains(workspaceColumns, c) && slices.ContainsFunc(projectTables, func(table []caller) bool { return slices.Contains(table, c) })
	}
	return op.Method != http.MethodGet && (slices.Contains(strings.Split(op.Path, "/"), "{project_id}") ||
		slices.ContainsFunc(rows, func(r matrixRow) bool { return r.op == op.ID && slices.ContainsFunc(r.columns, ofTheProjectLevel) }))
}

// Each tag left out of the workspace-first lock order has its catalog, and
// nothing else is left out, before any database: ① ownLockOrder's tags are
// issue, planning and asset; ② each one's catalog is every write of the
// contract tagged so (writesOn), no more, no less; ③ every other write that
// lands on a project (landsOnAProject) is a write on a project
// (writesOnAProject); ④ no catalog's write is among them (M7-M8-07.4; M8 P5
// spec §2.4 item 3, R2). Only ① and ② can fail on today's code:
// writesOnAProject keeps each write landsOnAProject takes but those of
// ownLockOrder's tags, so ③ holds as it is written, and ④ follows from ② (a
// catalog's writes carry its tag). ③ and ④ guard a later edit of
// writesOnAProject: ③ one that leaves out a write of its own accord, ④ one
// that no longer leaves a tag out.
func TestEachTagLeftOutOfTheWorkspaceFirstLocksHasItsCatalog(t *testing.T) {
	t.Parallel()
	ops, rows := apitest.Load(t).Operations(), matrixRows()
	if got, want := slices.Sorted(maps.Keys(ownLockOrder)), []string{"asset", "issue", "planning"}; !slices.Equal(got, want) {
		t.Errorf("the tags with a lock order of their own are %q, want %q", got, want)
	}
	onAProject := writesOnAProject(ops, rows)
	for tag, catalog := range ownLockOrder {
		if got, want := slices.Sorted(slices.Values(catalog)), writesOn(ops, tag); !slices.Equal(got, want) {
			t.Errorf("the catalog of %s has %q, want every tagged non-GET %s write %q", tag, got, tag, want)
		}
		for _, op := range catalog {
			if slices.Contains(onAProject, op) {
				t.Errorf("%s, in the catalog of %s, is a write on a project too", op, tag)
			}
		}
	}
	for _, op := range ops {
		own := slices.ContainsFunc(op.Tags, func(tag string) bool { _, own := ownLockOrder[tag]; return own })
		if landsOnAProject(op, rows) && !own && !slices.Contains(onAProject, op.ID) {
			t.Errorf("%s lands on a project, has no tag of ownLockOrder and is no write on a project", op.ID)
		}
	}
}
