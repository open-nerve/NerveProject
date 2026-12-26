package bootstrap

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
)

// contractDefault is a parameter's default as the contract documents it
// (M8 P3b spec §2.8): the operation, the parameter, and the value as a
// query writes it.
type contractDefault struct{ op, param, value string }

// stringDefaultCases are the contract's string defaults, a row each.
// TestEveryContractDefaultHasAServerCase holds them and limitDefaultCases
// to the contract's defaults, one for one. The two tests below run the
// rows, the notifications' those of listNotifications and the work items'
// every other, each row on a cell of its own: a row a test has no cell for
// fails it.
var stringDefaultCases = []contractDefault{
	{"listIssues", "sub_issue", "true"},
	{"listIssues", "archived", "false"},
	{"listWorkspaceIssues", "sub_issue", "true"},
	{"listMemberIssues", "sub_issue", "true"},
	{"listNotifications", "tab", "all"},
	{"listNotifications", "archived", "false"},
	{"listNotifications", "snoozed", "false"},
}

// defaultCell is a list's cell of a parameter's default: the account
// that lists, the path and query without the parameter, the other
// parameters of the list written out at their defaults so that the cell
// shows its own; the rows the default lists; and a value that is not
// the default, and the rows it lists instead.
type defaultCell struct {
	as, path string
	want     []string
	other    string
	otherIDs []string
}

// checkDefault holds the cell of row (M8 P3b spec §2.8, R10): the list
// left without the parameter is sent without it (leftOut) and lists the
// default's rows; written out at the default, it answers the same, byte
// for byte; at the other value, it lists the other rows, so the cell
// tells the default from another value.
func (w issueWorld) checkDefault(t *testing.T, row contractDefault, cell defaultCell) {
	t.Helper()
	answer := w.leftOut(t, cell.as, cell.path, row.param)
	if got := rowIDs(t, answer); !slices.Equal(got, slices.Sorted(slices.Values(cell.want))) {
		t.Errorf("GET %s without %s lists %v; want %v, the default's", cell.path, row.param, got, cell.want)
	}
	if written := w.send(t, cell.as, http.MethodGet, withParam(cell.path, row.param, row.value), "", http.StatusOK); written != answer {
		t.Errorf("GET %s with %s=%s answers %s; want the answer without it, %s", cell.path, row.param, row.value, written, answer)
	}
	other := w.send(t, cell.as, http.MethodGet, withParam(cell.path, row.param, cell.other), "", http.StatusOK)
	if got := rowIDs(t, other); !slices.Equal(got, slices.Sorted(slices.Values(cell.otherIDs))) {
		t.Errorf("GET %s with %s=%s lists %v; want %v", cell.path, row.param, cell.other, got, cell.otherIDs)
	}
}

// leftOut sends GET path as the account name, path's query leaving the
// parameter param out, as call does: built, checked against the contract,
// sent and its answer checked. Once checked, the request is still without
// param, its query as written; it answers the body of the 200.
func (w issueWorld) leftOut(t *testing.T, name, path, param string) string {
	t.Helper()
	req := newRequest(t, http.MethodGet, w.base+path, w.tokens[name], nil)
	written := req.URL.RawQuery
	w.contract.CheckRequest(t, req)
	if req.URL.Query().Has(param) || req.URL.RawQuery != written {
		t.Errorf("checked, GET %s sends the query %q; want %q, without %s", path, req.URL.RawQuery, written, param)
	}
	res, body := send(t, req)
	w.contract.CheckResponse(t, req, res)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("GET %s as %s = %d %s, want 200", path, name, res.StatusCode, body)
	}
	return string(body)
}

// withParam is path with param=value added to its query.
func withParam(path, param, value string) string {
	if strings.Contains(path, "?") {
		return path + "&" + param + "=" + value
	}
	return path + "?" + param + "=" + value
}

// rowIDs are the ids of the rows answer, a list's page, lists in data,
// sorted.
func rowIDs(t *testing.T, answer string) []string {
	t.Helper()
	var page struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	decodeAnswer(t, answer, &page)
	ids := make([]string, len(page.Data))
	for n, r := range page.Data {
		ids[n] = r.ID
	}
	return slices.Sorted(slices.Values(ids))
}

// The work-item lists without sub_issue list the work items under others
// too (sub_issue=true), and listIssues without archived only those not
// archived (archived=false) (M7-M8-06.1; M8 P3b spec §2.8). In Web, alice
// creates Parent, Child under it, both assigned to her, and a work item
// she completes and archives. Without sub_issue, Web's list, acme's and
// alice's assigned ones list Parent and Child, with sub_issue=false
// Parent alone; without archived, Web's lists Parent and Child, with
// archived=true the archived one alone. A cell writes the list's other
// default out (archived=false, sub_issue=true), so that each shows its
// own.
func TestIssueListsWithoutSubIssueOrArchivedTakeTheirDefaults(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	alice := w.ids["alice"]
	parent := w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":"Parent","assignee_ids":[%q]}`, alice))
	child := w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":"Child","parent_id":%q,"assignee_ids":[%q]}`, parent, alice))
	archived := w.doneWorkItem(t)
	w.send(t, "alice", http.MethodPost, "/api/v0/issues/"+archived.String()+"/archive", "", http.StatusOK)

	web := "/api/v0/projects/" + w.web.String() + "/issues"
	both, top := []string{parent.String(), child.String()}, []string{parent.String()}
	cells := map[contractDefault]defaultCell{
		{"listIssues", "sub_issue", "true"}:          {"alice", web + "?archived=false", both, "false", top},
		{"listIssues", "archived", "false"}:          {"alice", web + "?sub_issue=true", both, "true", []string{archived.String()}},
		{"listWorkspaceIssues", "sub_issue", "true"}: {"alice", "/api/v0/workspaces/acme/issues", both, "false", top},
		{"listMemberIssues", "sub_issue", "true"}: {"alice", "/api/v0/workspaces/acme/members/" + alice.String() + "/issues?relation=assigned",
			both, "false", top},
	}
	for _, row := range stringDefaultCases {
		if row.op == "listNotifications" {
			continue
		}
		t.Run(row.op+" "+row.param, func(t *testing.T) {
			cell, ok := cells[row]
			if !ok {
				t.Fatalf("no cell holds %s's %s=%s, a default of the contract", row.op, row.param, row.value)
			}
			w.checkDefault(t, row, cell)
		})
	}
}

// listNotifications without tab, archived or snoozed lists the all tab's
// notifications neither archived nor snoozed (tab=all, archived=false,
// snoozed=false) (M7-M8-06.1; M8 P3b spec §2.8). bob subscribes to
// Watched, which alice then renames three times, and alice's comment on
// Other mentions him, as in M7's world of notifications: bob is sent
// three notifications as Watched's subscriber and the mention, only in
// the mentions tab; he archives one of the three and snoozes another.
// Without each parameter his list is the third alone; with tab=mentions,
// the mention; with archived=true, the archived one; with snoozed=true,
// the snoozed one. A cell writes the other two parameters out at their
// defaults, so that each shows its own.
func TestNotificationsWithoutTabArchivedOrSnoozedTakeTheirDefaults(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	todo := webState{w.todo, "Todo", "unstarted"}
	watched, other := w.itemMade(t, "alice", "Watched", todo), w.itemMade(t, "alice", "Other", todo)
	// A fan-out reads the work item's subscribers when it runs: the creations' have run before bob subscribes.
	waitForFanouts(t, w.pool)
	w.send(t, "bob", http.MethodPost, "/api/v0/issues/"+watched.ID.String()+"/subscribe", "", http.StatusNoContent)
	for _, name := range []string{"Watched once", "Watched twice", "Watched thrice"} {
		w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+watched.ID.String(), fmt.Sprintf(`{"name":%q}`, name), http.StatusOK)
	}
	w.send(t, "alice", http.MethodPost, commentsOf(other.ID), fmt.Sprintf(`{"comment_html":%q}`, mentionHTML(w.ids["bob"])), http.StatusCreated)
	waitForFanouts(t, w.pool)
	subscribed := rowIDs(t, w.send(t, "bob", http.MethodGet, inboxPath+"?tab=all&archived=false&snoozed=false", "", http.StatusOK))
	mention := rowIDs(t, w.send(t, "bob", http.MethodGet, inboxPath+"?tab=mentions&archived=false&snoozed=false", "", http.StatusOK))
	if len(subscribed) != 3 || len(mention) != 1 {
		t.Fatalf("bob's all tab %v and mentions tab %v; want three notifications and one", subscribed, mention)
	}
	archivedOne, snoozedOne, plain := subscribed[0], subscribed[1], subscribed[2:]
	till := time.Now().Add(24 * time.Hour).UTC().Format(time.RFC3339Nano)
	w.send(t, "bob", http.MethodPatch, "/api/v0/notifications/"+archivedOne, `{"archived":true}`, http.StatusOK)
	w.send(t, "bob", http.MethodPatch, "/api/v0/notifications/"+snoozedOne, `{"snoozed_till":"`+till+`"}`, http.StatusOK)

	cells := map[contractDefault]defaultCell{
		{"listNotifications", "tab", "all"}:        {"bob", inboxPath + "?archived=false&snoozed=false", plain, "mentions", mention},
		{"listNotifications", "archived", "false"}: {"bob", inboxPath + "?tab=all&snoozed=false", plain, "true", []string{archivedOne}},
		{"listNotifications", "snoozed", "false"}:  {"bob", inboxPath + "?tab=all&archived=false", plain, "true", []string{snoozedOne}},
	}
	for _, row := range stringDefaultCases {
		if row.op != "listNotifications" {
			continue
		}
		t.Run(row.op+" "+row.param, func(t *testing.T) {
			cell, ok := cells[row]
			if !ok {
				t.Fatalf("no cell holds %s's %s=%s, a default of the contract", row.op, row.param, row.value)
			}
			w.checkDefault(t, row, cell)
		})
	}
}
