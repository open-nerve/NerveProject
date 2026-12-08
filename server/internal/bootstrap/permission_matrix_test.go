package bootstrap

import (
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"slices"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// The permission matrix (M3 design 9.2): each operation of the contract but
// those permission_matrix_exempt_test.go exempts, called over HTTP on the
// wired app and a real database by each kind of caller, its status and problem
// code asserted cell by cell, and where a row says so, what the answer holds.
// The data is prepared once: the accounts through the API, the workspaces and
// memberships through the workspace store, the projects, their memberships,
// states and labels through the project store, their work items through the
// issue store, the deleted workspace through the API, and the membership
// states no store makes alone through SQL (prepareMatrix). The cells that only
// read share one copy of it, and each cell that writes gets a copy of its own
// (pgtest.NewDatabaseFrom), so no cell sees another's writes. Each module's
// rows are in a file of their own (permission_matrix_<module>_test.go): a
// phase that adds an operation adds its row there, and what the row needs
// prepared in permission_matrix_prepare_test.go and
// permission_matrix_seeded_test.go; the labels' writer and check are beside
// their rows, the work items' in permission_matrix_seed_issues_test.go.

// caller is a column: an account, and how it stands to the workspace a row
// targets.
type caller string

const (
	callerAdmin   caller = "admin"
	callerMember  caller = "member"
	callerGuest   caller = "guest"
	callerNever   caller = "never a member"
	callerRemoved caller = "removed"
	callerDeleted caller = "workspace deleted"
)

// workspaceColumns are the columns of the workspace level, in the order of
// 9.2's table.
var workspaceColumns = []caller{callerAdmin, callerMember, callerGuest, callerNever, callerRemoved, callerDeleted}

// callerSoleAdmin is the column of a workspace's only active admin, for the
// cells of 9.2 that acme, with two admins, cannot give (P4a review §6):
// other's admin, the account never a member of acme, beside other's member,
// the removed member.
const callerSoleAdmin caller = "the only admin of other"

// soleAdminColumns are the columns of the only admin's table: his alone.
var soleAdminColumns = []caller{callerSoleAdmin}

// workspaceOf is the slug of the workspace a column's cells target: the
// prepared workspace; the deleted one its caller was the admin of; other,
// for its only admin.
func workspaceOf(c caller) string {
	switch c {
	case callerDeleted:
		return "gone"
	case callerSoleAdmin:
		return "other"
	}
	return "acme"
}

// cell is an answer: the status and, for a problem, its code.
type cell struct {
	status int
	code   string
}

// String is the answer as a failure prints it: the status, then the code
// of a problem.
func (c cell) String() string {
	if c.code == "" {
		return fmt.Sprint(c.status)
	}
	return fmt.Sprintf("%d %s", c.status, c.code)
}

var (
	cellOK        = cell{status: http.StatusOK}
	cellCreated   = cell{status: http.StatusCreated}
	cellNoContent = cell{status: http.StatusNoContent}
	cellForbidden = cell{http.StatusForbidden, "forbidden"}
)

// matrixRow is an operation's row: the request each caller sends, which can
// name a row prepareMatrix seeded, and the answer each gets, by the name of
// the caller's column.
type matrixRow struct {
	op      string // operationId
	variant string // what sets the row apart from the operation's other rows
	write   bool   // each cell on a copy of its own
	config  func(*config.Config)
	// columns are the row's columns: nil for the workspace level's
	// (workspaceColumns), or a table of matrixTables, as projectColumns.
	columns []caller
	request func(c caller, s seeded) (method, path, body string)
	cells   map[caller]cell
	// check, when set, runs on each answer that is not a problem and is its
	// cell's: what the answer holds for that caller, the seeded ids to
	// compare its ids with.
	check func(t *testing.T, c caller, s seeded, answer string)
	// refusal, when set, is the one error each 422 cell of the row holds, as
	// "field code": the refusal the row names, not another.
	refusal string
	// prepare, when set, changes each cell's copy, at url, before its app
	// starts: what the row's case needs that the prepared data lacks.
	prepare func(t *testing.T, c caller, s seeded, url string)
}

func (r matrixRow) name() string {
	if r.variant == "" {
		return r.op
	}
	return r.op + ", " + r.variant
}

// columnsOf are the columns r has cells for: its own, or the workspace
// level's.
func (r matrixRow) columnsOf() []caller {
	if r.columns == nil {
		return workspaceColumns
	}
	return r.columns
}

// every is the same answer in every workspace column.
func every(answer cell) map[caller]cell {
	cells := map[caller]cell{}
	for _, c := range workspaceColumns {
		cells[c] = answer
	}
	return cells
}

// sameRequest is the request of a row whose callers all send the same.
func sameRequest(method, path, body string) func(caller, seeded) (string, string, string) {
	return func(caller, seeded) (string, string, string) { return method, path, body }
}

// decodeAnswer decodes a cell's answer into v for a row's check.
func decodeAnswer(t *testing.T, answer string, v any) {
	t.Helper()
	if err := json.Unmarshal([]byte(answer), v); err != nil {
		t.Fatalf("the answer %s: %v", answer, err)
	}
}

// matrixRows are the rows, each module's from its file.
func matrixRows() []matrixRow {
	return slices.Concat(workspaceMatrixRows(), projectMatrixRows(), memberMatrixRows(), membershipMatrixRows(), stateMatrixRows(),
		labelMatrixRows(), draftMatrixRows(), searchMatrixRows(), issueMatrixRows(), issueUpdateMatrixRows(), issueArchiveMatrixRows(), issueListMatrixRows(), memberIssueMatrixRows(), subIssueMatrixRows(), relationMatrixRows(), intakeMatrixRows(), intakeItemMatrixRows(), collaborationMatrixRows(), subscriptionMatrixRows(), linkMatrixRows(), assetMatrixRows(), cycleMatrixRows(), transferMatrixRows(), moduleMatrixRows(), moduleLinkMatrixRows(), guestsSeeAllMatrixRows(), countMatrixRows(), notificationMatrixRows(), viewMatrixRows(), favoriteMatrixRows(), recentVisitMatrixRows(), webhookMatrixRows())
}

// matrixApps is how many cells may run an app of their own at once: each
// cell that writes, or whose row has a config, takes a slot while its app
// runs. Each app's pool opens up to testConfig's MaxConns (4) connections,
// besides the reads app's and pgtest's admin pool (4 each), against the
// container's max_connections of 100.
const matrixApps = 8

// Each cell of the matrix, in parallel: a reading cell on the reads' copy,
// a cell with an app of its own (a writing cell, or one whose row has a
// config) on its copy, at most matrixApps of those at once. Every cell a
// row has runs, of whichever level, and is counted: a run over a list of
// columns would skip the cells of the other level's in silence, and fails
// here; TestThePermissionMatrixCoversEveryOperation holds a row's cells to
// its own columns. Every answer a row's check is for is checked, and
// counted: a harness that skipped the checks would fail.
func TestPermissionMatrix(t *testing.T) {
	d := prepareMatrix(t)
	contract := apitest.Load(t)
	reads := startApp(t, d.config(t, pgtest.NewDatabaseFrom(t, d.url), nil), migrations.FS())
	apps := make(chan struct{}, matrixApps)
	var checked, toCheck atomic.Int64
	t.Cleanup(func() {
		if !t.Failed() && checked.Load() != toCheck.Load() {
			t.Errorf("%d answers checked, want %d", checked.Load(), toCheck.Load())
		}
	})
	var launched, declared int
	for _, r := range matrixRows() {
		declared += len(r.cells)
		for _, c := range slices.Sorted(maps.Keys(r.cells)) {
			want := r.cells[c]
			launched++
			t.Run(r.name()+"/"+string(c), func(t *testing.T) {
				t.Parallel()
				// Counted in the cell: a -run of some cells expects only
				// their checks.
				if r.check != nil && want.code == "" {
					toCheck.Add(1)
				}
				base := reads
				if r.write || r.config != nil {
					apps <- struct{}{}
					// Registered before the app's: cleanups run last first,
					// so the slot is freed once the app is closed.
					t.Cleanup(func() { <-apps })
					url := pgtest.NewDatabaseFrom(t, d.url)
					if r.prepare != nil {
						r.prepare(t, c, d.seeded.in(t), url)
					}
					base = startApp(t, d.config(t, url, r.config), migrations.FS())
				}
				method, path, body := r.request(c, d.seeded.in(t))
				status, answer := call(t, contract, method, base+path, d.tokens[accountOf(c)], body)
				got := cell{status: status}
				if status >= http.StatusBadRequest {
					got.code = problemCode(t, []byte(answer))
				}
				if got != want {
					t.Errorf("%s %s = %d %s, want %s", method, path, status, strings.TrimSpace(answer), want)
					return
				}
				if r.refusal != "" && got == cellValidationFailed && oneError(t, []byte(answer)) != r.refusal {
					t.Errorf("%s %s = %s, want its one error %s", method, path, strings.TrimSpace(answer), r.refusal)
				}
				if r.check != nil && got.code == "" {
					r.check(t, c, d.seeded.in(t), answer)
					checked.Add(1)
				}
			})
		}
	}
	if launched != declared {
		t.Errorf("%d cells run, want the rows' %d", launched, declared)
	}
}
