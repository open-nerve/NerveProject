package bootstrap

import (
	"fmt"
	"maps"
	"net/http"
	"path"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
)

// The columns of the project level (M3 design 9.2), the accounts that call
// from them, and the projects they target.

// The project level's columns that are not the workspace level's. PA, PM
// and the member before are workspace members; PG, and WG-, the workspace's
// guests; PM+WA and WA-, its admins. X is the workspace level's three
// outsiders: never a member, removed, and the deleted workspace's.
const (
	callerProjectAdmin   caller = "project admin"                      // PA
	callerProjectMember  caller = "project member"                     // PM
	callerProjectGuest   caller = "project guest"                      // PG: the workspace's guest
	callerMemberAndAdmin caller = "project member and workspace admin" // PM+WA
	callerAdminOnly      caller = "workspace admin only"               // WA-: the workspace's admin
	callerMemberPublic   caller = "workspace member only, public"      // WM-公: the workspace's member
	callerMemberPrivate  caller = "workspace member only, private"     // WM-私: the workspace's member
	callerGuestOnly      caller = "workspace guest only"               // WG-
	callerBefore         caller = "project member before"              // P-前: ended in the private project
	// The columns of 9.2's small table of acme's archived project, which is
	// public: PA on it; X, never a member of acme; and the workspace's
	// member, who sees it and is none of its members. The two that are not
	// PA show that its 409 project.archived comes after the decision: an
	// account that does not see the project, or may not change it, learns
	// nothing of its state.
	callerArchivedAdmin  caller = "archived project admin"
	callerArchivedNever  caller = "never a member, archived"
	callerArchivedMember caller = "workspace member only, archived"
)

// projectColumns are the columns of the project level, in the order of
// 9.2's table, X as its three accounts.
var projectColumns = []caller{callerProjectAdmin, callerProjectMember, callerProjectGuest, callerMemberAndAdmin, callerAdminOnly,
	callerMemberPublic, callerMemberPrivate, callerGuestOnly, callerBefore, callerNever, callerRemoved, callerDeleted}

// archivedColumns are the columns of the archived project's table (9.2).
var archivedColumns = []caller{callerArchivedAdmin, callerArchivedNever, callerArchivedMember}

// matrixAccounts are the accounts prepareMatrix registers, in this order:
// the issue table's workspace admin who is only a guest of acme's public
// project (M4 design 9.2), then each workspace column's, and each project
// column's that is none of those (M3 design 9.2: eleven): twelve. He comes
// before acme's admin, who made the work item that the issue table's two
// columns on another's name (issueOf), and the guest after acme's admin:
// an account's id grows as accounts register (uuid.NewV7), so that the
// maker's id is after one caller's and before the other's, and a guest
// rule that told another's work item by the ids' order, not by its maker,
// fails one of the two.
var matrixAccounts = slices.Concat([]caller{callerAdminGuest}, workspaceColumns, []caller{callerProjectAdmin, callerProjectMember,
	callerMemberAndAdmin, callerGuestOnly, callerBefore})

// accountOf is the account a column's cells call as: a project column that
// is a workspace column's account under the project level's name is that
// account.
func accountOf(c caller) caller {
	switch c {
	case callerArchivedAdmin:
		return callerProjectAdmin
	case callerArchivedNever, callerSoleAdmin:
		return callerNever
	case callerProjectGuest, callerGuestAll, callerGuestOwn, callerGuestOthers:
		return callerGuest
	case callerCreator:
		return callerProjectMember
	case callerAdminGuestOwn:
		return callerAdminGuest
	case callerAdminOnly:
		return callerAdmin
	case callerMemberPublic, callerMemberPrivate, callerArchivedMember:
		return callerMember
	}
	return c
}

// projectOf is the key of the project a project column's cells target:
// acme's private project for the columns about it, and for the guest who
// sees every work item, which it shows its guests (guestViewAll); its
// archived one for the archived project's, gone's for the deleted
// workspace's, acme's public one for every other; PA, PM and PM+WA
// answer alike in both, PG too but on another's work item, which only
// the private one shows him (callerGuestAll), and WG- too (9.2).
func projectOf(c caller) string {
	switch c {
	case callerMemberPrivate, callerBefore, callerGuestAll:
		return "acme/private"
	case callerArchivedAdmin, callerArchivedNever, callerArchivedMember:
		return "acme/archived"
	case callerDeleted:
		return "gone/project"
	}
	return "acme/public"
}

// Every account of a column is registered, and every account registered is
// some column's: a column whose account prepareMatrix did not register would
// call with no token, and its cells answer 401 whatever the rule. The
// columns are the workspace level's and those of every table a row may
// name (matrixTables), so that a new table's are checked once it is listed.
func TestEveryColumnCallsAsARegisteredAccount(t *testing.T) {
	t.Parallel()
	var used []caller
	for _, c := range slices.Concat(workspaceColumns, slices.Concat(matrixTables...)) {
		if !slices.Contains(matrixAccounts, accountOf(c)) {
			t.Errorf("column %s calls as %s, which prepareMatrix does not register", c, accountOf(c))
		}
		used = append(used, accountOf(c))
	}
	for _, a := range matrixAccounts {
		if !slices.Contains(used, a) {
			t.Errorf("the account %s is no column's", a)
		}
	}
	if len(matrixAccounts) != 12 {
		t.Errorf("%d accounts, want M3 9.2's 11 and M4 9.2's workspace admin who is a project guest", len(matrixAccounts))
	}
	// account names a registered account: PG's column, whose account is the
	// workspace's guest, is none, and fails the test at once; an account is
	// uuid.Nil until prepareMatrix registers its id, so that a request built
	// without a database names one still (matrixViolations).
	if failed, want := fatalOf(func(tb testing.TB) { newSeeded().in(tb).account(callerProjectGuest) }),
		"no account project guest is registered"; failed != want {
		t.Errorf("the account of PG's column itself: failed with %q, want %q", failed, want)
	}
	s := newSeeded().in(t)
	for _, a := range matrixAccounts {
		if id := s.account(a); id != uuid.Nil() {
			t.Errorf("the account %s before prepareMatrix registers it = %s, want uuid.Nil", a, id)
		}
	}
}

// Each table of matrixTables is of one level: the project level
// (projectTables), whose rows writesOnAProject takes for writes on a
// project, or the workspace level (workspaceLevelTables), whose rows it
// does not. A table appended to matrixTables alone, of neither level, fails
// here, and so does one listed at both: either would leave its rows'
// writes classed by accident.
func TestEachMatrixTableIsOfOneLevel(t *testing.T) {
	t.Parallel()
	for _, table := range matrixTables {
		same := func(other []caller) bool { return slices.Equal(other, table) }
		if project, workspace := slices.ContainsFunc(projectTables, same), slices.ContainsFunc(workspaceLevelTables, same); project == workspace {
			t.Errorf("the table %q: of the project level %v, of the workspace level %v; want it of one", table, project, workspace)
		}
	}
}

// noProjectTable is what matrixViolations reports of a row of op whose
// cells name param, a project or a row under one, from columns of no
// project table (projectTables): one violation for each, in the order
// given.
func noProjectTable(op, param string, columns ...caller) []string {
	var want []string
	for _, c := range columns {
		want = append(want, fmt.Sprintf("row %s, %s: %s from a column of no project table (projectTables): "+
			"a project's row names its columns", op, c, param))
	}
	return want
}

// Each check of the project level's columns and of the not-target
// parameters fails on its counterexample: a project row's columns are
// projectColumns, each cell aims at its column's project, or at a row
// seeded under it (a membership, a state), and a parameter listed as not a
// target leaves the path's others checked.
func TestMatrixViolationsCatchesEachColumnGap(t *testing.T) {
	t.Parallel()
	s := newSeeded().in(t)
	getProject := apitest.Operation{ID: "getProject", Tags: []string{"project"}, Method: http.MethodGet, Path: "/api/v0/projects/{project_id}"}
	cells := map[caller]cell{}
	for _, c := range projectColumns {
		cells[c] = cellOK
	}
	toProject := func(c caller, s seeded) (string, string, string) {
		return http.MethodGet, "/api/v0/projects/" + s.project(projectOf(c)).String(), ""
	}
	row := matrixRow{op: getProject.ID, columns: projectColumns, request: toProject, cells: cells}
	// with is row with change made to a copy of it.
	with := func(change func(r *matrixRow)) matrixRow {
		r := row
		r.cells = maps.Clone(cells)
		change(&r)
		return r
	}
	// aimed is row, but the column at's cell aims at the project key.
	aimed := func(at caller, key string) matrixRow {
		return with(func(r *matrixRow) {
			r.request = func(c caller, s seeded) (string, string, string) {
				if c == at {
					return http.MethodGet, "/api/v0/projects/" + s.project(key).String(), ""
				}
				return toProject(c, s)
			}
		})
	}
	identifiers := apitest.Operation{ID: "checkProjectIdentifier", Tags: []string{"project"}, Method: http.MethodGet,
		Path: "/api/v0/workspaces/{slug}/project-identifiers/{identifier}"}
	checks := matrixRow{op: identifiers.ID, request: toWorkspace(http.MethodGet, "/project-identifiers/WEB", ""), cells: every(cellOK)}
	listed := matrixExemptions{notTargets: map[notTarget]string{{identifiers.Path, "{identifier}"}: "an identifier asked about"}}
	ops := []apitest.Operation{getProject, identifiers}
	if got := matrixViolations(ops, listed, []matrixRow{row, checks}, s, nil); len(got) != 0 {
		t.Fatalf("a matching matrix: %q, want none", got)
	}
	public, private := s.project("acme/public").String(), s.project("acme/private").String()
	tests := []struct {
		name   string
		exempt matrixExemptions
		rows   []matrixRow
		want   []string
	}{
		{"a project row without a cell for PA", listed, []matrixRow{with(func(r *matrixRow) { delete(r.cells, callerProjectAdmin) }), checks},
			[]string{"row getProject has no cell for project admin"}},
		{"a project row with a workspace column's cell", listed, []matrixRow{with(func(r *matrixRow) { r.cells[callerAdmin] = cellOK }), checks},
			[]string{"row getProject has a cell for admin, which is none of its columns"}},
		{"a workspace row with a project column's cell", listed, []matrixRow{row, func() matrixRow {
			r := checks
			r.cells = maps.Clone(checks.cells)
			r.cells[callerBefore] = cellOK
			return r
		}()}, []string{"row checkProjectIdentifier has a cell for project member before, which is none of its columns"}},
		{"a cell of another column's project", listed, []matrixRow{with(func(r *matrixRow) {
			r.request = func(c caller, s seeded) (string, string, string) {
				if c == callerMemberPrivate {
					return http.MethodGet, "/api/v0/projects/" + public, ""
				}
				return toProject(c, s)
			}
		}), checks}, []string{fmt.Sprintf("row getProject, %s: {project_id} %s is not its column's project acme/private, %s",
			callerMemberPrivate, public, private)}},
		// The X columns answer alike wherever they aim; what they aim at is
		// what they test: gone's project, deleted with it, hidden from its
		// admin; the public project, which any member of acme sees, and the
		// removed member, his memberships of acme and of it ended, does not.
		{"the deleted workspace's column at acme's project", listed, []matrixRow{aimed(callerDeleted, "acme/public"), checks},
			[]string{fmt.Sprintf("row getProject, %s: {project_id} %s is not its column's project gone/project, %s", callerDeleted, public,
				s.project("gone/project"))}},
		{"the removed member's column at the private project", listed, []matrixRow{aimed(callerRemoved, "acme/private"), checks},
			[]string{fmt.Sprintf("row getProject, %s: {project_id} %s is not its column's project acme/public, %s", callerRemoved, private,
				public)}},
		{"a project row of PA's column alone", listed, []matrixRow{with(func(r *matrixRow) {
			r.columns, r.cells = projectColumns[:1], map[caller]cell{callerProjectAdmin: cellOK}
		}), checks}, []string{`row getProject has the columns ["project admin"], which are no table of the matrix`}},
		// A project's operation in a workspace-level row: each of its six
		// cells aims at its column's project, and the project level's own
		// columns are never asked.
		{"a project operation in a workspace-level row", listed, []matrixRow{with(func(r *matrixRow) {
			r.columns, r.cells = nil, every(cellOK)
		}), checks}, noProjectTable("getProject", "{project_id}", callerAdmin, callerMember, callerGuest)},
		// The only admin's table is a table a row may name, and no project
		// table: a project's operation in it is the same gap.
		{"a project operation in the only admin's row", listed, []matrixRow{with(func(r *matrixRow) {
			r.columns, r.cells = soleAdminColumns, map[caller]cell{callerSoleAdmin: cellOK}
		}), checks}, noProjectTable("getProject", "{project_id}", callerSoleAdmin)},
		{"a {slug} of another column's workspace beside a listed {identifier}", listed, []matrixRow{row, func() matrixRow {
			r := checks
			r.request = sameRequest(http.MethodGet, "/api/v0/workspaces/acme/project-identifiers/WEB", "")
			return r
		}()}, []string{"row checkProjectIdentifier, workspace deleted: targets the workspace acme, not its column's gone"}},
		{"an {identifier} not listed", matrixExemptions{}, []matrixRow{row, checks}, func() []string {
			var want []string
			for _, c := range workspaceColumns {
				want = append(want, fmt.Sprintf("row checkProjectIdentifier, %s: {identifier} is no target the matrix knows: "+
					"list /api/v0/workspaces/{slug}/project-identifiers/{identifier} as not a target, with its reason", c))
			}
			return want
		}()},
		{"a not-target parameter its path does not have", matrixExemptions{notTargets: map[notTarget]string{
			{identifiers.Path, "{identifier}"}: "an identifier asked about", {identifiers.Path, "{project_id}"}: "a mistake"}},
			[]matrixRow{row, checks},
			[]string{"the not-target {project_id} of /api/v0/workspaces/{slug}/project-identifiers/{identifier} is no parameter of an operation's path"}},
	}
	for _, tt := range tests {
		if got := matrixViolations(ops, tt.exempt, tt.rows, s, nil); !slices.Equal(got, tt.want) {
			t.Errorf("%s: %q, want %q", tt.name, got, tt.want)
		}
	}
	// A row under a project that a path names by its id (underProject: a
	// membership, a state, a label) is one seeded in the column's project,
	// from a column of a project table.
	for _, under := range []struct {
		op      apitest.Operation
		what    string
		named   func(c caller, s seeded) uuid.UUID // the row each column's cell names
		another uuid.UUID                          // a row of acme's public project, which WM-私's is not
	}{
		{apitest.Operation{ID: "updateProjectMember", Tags: []string{"project"}, Method: http.MethodPatch,
			Path: "/api/v0/project-members/{project_member_id}"}, "membership", func(c caller, s seeded) uuid.UUID {
			key, member := projectMemberOf(c)
			return s.projectMember(key, member)
		}, s.projectMember("acme/public", callerProjectMember)},
		{apitest.Operation{ID: "updateState", Tags: []string{"project"}, Method: http.MethodPatch, Path: "/api/v0/states/{state_id}"}, "state",
			func(c caller, s seeded) uuid.UUID { return s.state(projectOf(c), "Todo") }, s.state("acme/public", "Todo")},
		{apitest.Operation{ID: "updateLabel", Tags: []string{"project"}, Method: http.MethodPatch, Path: "/api/v0/labels/{label_id}"}, "label",
			func(c caller, s seeded) uuid.UUID { return s.label(projectOf(c), "Bug") }, s.label("acme/public", "Bug")},
	} {
		prefix, param := path.Split(under.op.Path)
		changes := matrixRow{op: under.op.ID, write: true, columns: projectColumns, cells: cells,
			request: func(c caller, s seeded) (string, string, string) {
				return under.op.Method, prefix + under.named(c, s).String(), ""
			}}
		// privateNames is changes, but WM-私's cell names id.
		privateNames := func(id uuid.UUID) matrixRow {
			r := changes
			r.request = func(c caller, s seeded) (string, string, string) {
				if c == callerMemberPrivate {
					return under.op.Method, prefix + id.String(), ""
				}
				return changes.request(c, s)
			}
			return r
		}
		inWorkspaceRow := changes
		inWorkspaceRow.columns, inWorkspaceRow.cells = nil, every(cellOK)
		noTable := noProjectTable(under.op.ID, param, callerAdmin, callerMember, callerGuest)
		elsewhere := func(id uuid.UUID) []string {
			return []string{fmt.Sprintf("row %s, %s: %s %s is no %s seeded in its column's project acme/private", under.op.ID, callerMemberPrivate,
				param, id, under.what)}
		}
		for _, tt := range []struct {
			name string
			row  matrixRow
			want []string
		}{
			{"rows of their columns' projects", changes, nil},
			{"a row of another column's project", privateNames(under.another), elsewhere(under.another)},
			{"an id no seeded row has", privateNames(uuid.Nil()), elsewhere(uuid.Nil())},
			{"a row in a workspace-level row", inWorkspaceRow, noTable},
		} {
			if got := matrixViolations(append(ops, under.op), listed, []matrixRow{row, checks, tt.row}, s, nil); !slices.Equal(got, tt.want) {
				t.Errorf("%s, %s: %q, want %q", under.what, tt.name, got, tt.want)
			}
		}
	}

	// Reaction codes are value parameters only in the documented issue reaction path.
	reactionPattern := "/api/v0/issues/{issue_id}/reactions/{reaction}"
	reactionPath := "/api/v0/issues/" + s.issue(projectOf(callerProjectAdmin), issueOf(callerProjectAdmin)).String() + "/reactions/"
	for _, tt := range []struct {
		pattern, path string
		valid         bool
	}{{reactionPattern, reactionPath + "128077", true},
		{"/api/v0/issue-comments/{comment_id}/reactions/{reaction}", commentReactionsOf(s.comment(projectOf(callerProjectAdmin), issueOf(callerProjectAdmin))) + "/128077", true},
		{"/api/v0/issue-comments/{comment_id}/reactions/{reaction}", commentReactionsOf(s.comment(projectOf(callerProjectAdmin), issueOf(callerProjectAdmin))) + "/1", false}, {reactionPattern, reactionPath + "1", false}, {"/api/v0/reactions/{reaction}", "/api/v0/reactions/128077", false}} {
		v := targetViolation(tt.pattern, tt.path, callerProjectAdmin, s, func(string) bool { return false })
		if (v == "") != tt.valid {
			t.Errorf("reaction target %s: %q", tt.path, v)
		}
	}
	// A parameter passed over before another leaves that one checked too.
	if v := targetViolation("/api/v0/project-identifiers/{identifier}/projects/{project_id}", "/api/v0/project-identifiers/WEB/projects/"+public,
		callerMemberPrivate, s, func(param string) bool { return param == "{identifier}" }); v == "" {
		t.Error("a {project_id} of another column's project after a parameter passed over: no violation")
	}
	// A project never seeded fails the test at once, and names it.
	failed := fatalOf(func(tb testing.TB) {
		matrixViolations(ops, listed, []matrixRow{with(func(r *matrixRow) {
			r.request = func(c caller, s seeded) (string, string, string) {
				return http.MethodGet, "/api/v0/projects/" + s.project("acme/nothing").String(), ""
			}
		})}, newSeeded().in(tb), nil)
	})
	if want := "no project acme/nothing is seeded"; failed != want {
		t.Errorf("a project never seeded: failed with %q, want %q", failed, want)
	}
	// So does a project membership never seeded.
	failed = fatalOf(func(tb testing.TB) { newSeeded().in(tb).projectMember("acme/public", callerNever) })
	if want := "no membership of acme/public by never a member is seeded"; failed != want {
		t.Errorf("a project membership never seeded: failed with %q, want %q", failed, want)
	}
	// A state never seeded.
	failed = fatalOf(func(tb testing.TB) { newSeeded().in(tb).state("acme/public", "Triaged") })
	if want := "no state Triaged of acme/public is seeded"; failed != want {
		t.Errorf("a state never seeded: failed with %q, want %q", failed, want)
	}
	// And a label never seeded.
	failed = fatalOf(func(tb testing.TB) { newSeeded().in(tb).label("acme/public", "Bugs") })
	if want := "no label Bugs of acme/public is seeded"; failed != want {
		t.Errorf("a label never seeded: failed with %q, want %q", failed, want)
	}
}
