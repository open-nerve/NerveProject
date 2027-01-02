package bootstrap

import (
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The independent client knows only the two wire formats and the public
// output of find_issues. It never constructs or interprets a native cursor.
type findClient struct {
	rig            *exchangeRig
	token, edition string
}

type findResult struct {
	data         map[string]any
	keys, refs   []string
	continuation map[string]any
	cut          bool
}

func (c findClient) page(t *testing.T, args map[string]any, want ...string) findResult {
	t.Helper()
	a, text, bad := mcpToolHTTP(t, c.rig.router, c.token, c.edition, "find_issues", args)
	var decoded map[string]any
	if bad || a["status"] != "ok" || a["written"] != false || len(text) > 4096 || json.Unmarshal([]byte(text), &decoded) != nil || !reflect.DeepEqual(a, decoded) {
		t.Fatal("invalid search/list result", a["code"])
	}
	data, _ := a["data"].(map[string]any)
	rows, ok := data["items"].([]any)
	if !ok || data["order_by"] == nil || data["as_of"] == nil {
		t.Fatal("incomplete result metadata")
	}
	r := findResult{data: data, cut: a["truncated"] == true}
	for _, raw := range rows {
		item := raw.(map[string]any)
		key, _ := item["key"].(string)
		ref, _ := item["ref"].(string)
		if key == "" || ref == "" || item["revision"] == nil {
			t.Fatal("unusable search result")
		}
		r.keys = append(r.keys, key)
		r.refs = append(r.refs, ref)
	}
	if !slices.Equal(r.keys, want) {
		t.Fatalf("expected %d visible items in native order, received %d", len(want), len(r.keys))
	}
	if n, ok := a["next"].(map[string]any); ok && n["tool"] == "find_issues" {
		r.continuation = n["arguments"].(map[string]any)
		if len(r.continuation) != 1 || r.continuation["cursor"] == nil || r.continuation["cursor"] != data["cursor"] {
			t.Fatal("incomplete continuation")
		}
	}
	if (r.continuation != nil) != (data["cursor"] != nil) {
		t.Fatal("cursor without a usable next call")
	}
	return r
}

func (c findClient) unsupported(t *testing.T, args map[string]any) {
	t.Helper()
	a, _, bad := mcpToolHTTP(t, c.rig.router, c.token, c.edition, "find_issues", args)
	if !bad || a["code"] != "unsupported_filter" || a["data"] != nil {
		t.Fatal("unsupported combination should fail without a broader query")
	}
}

func (c findClient) invalid(t *testing.T, args map[string]any) {
	t.Helper()
	mcpResult(t, mcpToolRequest(t, c.rig.router, c.token, c.edition, "find_issues", args), http.StatusBadRequest, -32602)
}

func TestMCPFindPagingAndHiddenProjects(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	actor := w.ids["bob"]
	hidden := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Other", "OPS")
	w.makeMember(t, "bob", hidden, shared.RoleMember)
	var visible []uuid.UUID
	for i := 1; i <= 6; i++ {
		priority := []string{"urgent", "high"}[i%2]
		body := fmt.Sprintf(`{"name":"Work","assignee_ids":%s,"priority":%q,"target_date":"2027-01-%02d"}`, idArray(actor), priority, i)
		w.newWorkItemIn(t, hidden, body)
		if i == 6 {
			body = strings.TrimSuffix(body, "}") + fmt.Sprintf(`,"parent_id":%q}`, visible[0])
		}
		visible = append(visible, w.newWorkItemIn(t, w.web, body))
	}
	w.newWorkItemIn(t, w.web, `{"name":"unassigned"}`)
	w.doneWorkItem(t)
	// The project REST order is the expected order in a workspace narrowed
	// to this project. Hidden rows are real, interleaved and also assigned.
	query := "?assignee_id=me&priority=high,urgent&state_group=backlog,unstarted,started&target_date=2027-01-02..&target_date=..2027-01-06"
	native := checkListEnvelope(t, w.send(t, "bob", http.MethodGet, "/api/v0/projects/"+w.web.String()+"/issues"+query, "", 200), false, false)
	if native.Total != 5 || len(native.Data) != 5 {
		t.Fatal("native fixture does not cover three pages")
	}
	for i, row := range native.Data {
		if row.ID != visible[5-i] {
			t.Fatal("native order")
		}
	}
	token := e.readToken(t, actor, w.acme, w.web)
	c := findClient{e, token, "2026-07-28"}
	filters := map[string]any{"open": true, "assignee": "me", "due": []string{"2027-01-02..", "..2027-01-06"}, "priority": []string{"high", "urgent"}}
	args := map[string]any{"filters": filters, "limit": 2}
	walk := func(args map[string]any) map[string]any {
		t.Helper()
		var second map[string]any
		for i, keys := range [][]string{{"WEB-6", "WEB-5"}, {"WEB-4", "WEB-3"}, {"WEB-2"}} {
			page := c.page(t, args, keys...)
			if page.data["total"] != float64(5) || page.data["order_by"] != "-created_at" || (i < 2) != (page.continuation != nil) {
				t.Fatal("visible total or page boundary changed", i)
			}
			f, _ := page.data["filters"].(map[string]any)
			if f["open"] != true || f["assignee"] != "me" {
				t.Error("effective conditions absent", i)
			}
			args = page.continuation
			if i == 0 {
				second = args
			}
		}
		return second
	}
	second := walk(args)
	w.newWorkItemIn(t, hidden, `{"name":"hidden","priority":"urgent","target_date":"2027-01-03","assignee_ids":`+idArray(actor)+`}`)
	c.edition = "2025-11-25"
	walk(args)
	c.page(t, second, "WEB-4", "WEB-3")
	withProject := maps.Clone(args)
	withProject["project"] = "WEB"
	walk(withProject)
	bad := maps.Clone(second)
	bad["filters"] = map[string]any{"open": true}
	c.invalid(t, bad)
	other := findClient{e, e.readToken(t, actor, w.acme, w.web), "2026-07-28"}
	other.invalid(t, second)
}

func TestMCPFindWorkspaceGuestAndProfile(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	person := w.ids["bob"]
	body := `{"name":"Assigned","assignee_ids":` + idArray(person) + `}`
	first := w.newWorkItemIn(t, w.web, body)
	second := w.newWorkItemBy(t, "bob", w.web, body)
	native := memberListIDs(t, w, "bob", "bob", "assigned", "", first, second)
	if native.Total != 2 {
		t.Fatal("native fixture")
	}
	c := findClient{e, e.readToken(t, person, w.acme, w.web), "2026-07-28"}
	assigned := map[string]any{"profile": map[string]any{"person": "me", "relation": "assigned"}, "limit": 1}
	one := c.page(t, assigned, "WEB-2")
	if one.data["total"] != float64(2) || one.continuation == nil {
		t.Fatal("profile missing a page")
	}
	c.page(t, one.continuation, "WEB-1")
	c.page(t, map[string]any{"profile": map[string]any{"person": "me", "relation": "created"}, "project": "WEB"}, "WEB-2")
	c.page(t, map[string]any{"profile": map[string]any{"person": "me", "relation": "subscribed"}}, "WEB-2", "WEB-1")
	me := map[string]any{"filters": map[string]any{"assignee": "me"}}
	c.page(t, me, "WEB-2", "WEB-1")
	workspaceMember := queryIDs(t, w.pool, "SELECT id FROM workspace_members WHERE workspace_id=$1 AND member_id=$2", w.acme, person)[0]
	w.send(t, "alice", http.MethodPatch, "/api/v0/workspace-members/"+workspaceMember.String(), `{"role":5}`, 200)
	w.send(t, "bob", http.MethodGet, memberIssuesPath(w, "bob")+"?relation=assigned", "", 403)
	c.invalid(t, assigned)
	c.invalid(t, one.continuation)
	// The native workspace demotion also demotes project membership.
	// Even a task assigned to Bob is hidden if somebody else created it.
	native = checkListEnvelope(t, w.send(t, "bob", http.MethodGet, workspaceIssuesPath+"?assignee_id=me", "", 200), false, false)
	if native.Total != 1 || len(native.Data) != 1 || native.Data[0].ID != second {
		t.Fatal("native guest visibility")
	}
	c.page(t, me, "WEB-2")
	c.page(t, map[string]any{"query": "Assigned"}, "WEB-2")
}

func TestMCPFindAuthorizedSearchTwins(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	dotted := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Dotted", "İ")
	w.makeMember(t, "bob", dotted, shared.RoleMember)
	first := w.newWorkItemIn(t, dotted, `{"name":"Candidate","description_html":"<p>unsearchable</p>"}`)
	w.newWorkItemIn(t, dotted, `{"name":"Candidate"}`)
	c := findClient{e, e.readToken(t, w.ids["bob"], w.acme, dotted), "2026-07-28"}
	verify := func() {
		t.Helper()
		searchHTTPIDs(t, w, "bob", "q=I-1&project_id="+dotted.String(), first)
		selected := c.page(t, map[string]any{"query": "I-1"}, "İ-1")
		c.page(t, map[string]any{"query": "01", "project": "İ"}, "İ-1")
		c.page(t, map[string]any{"query": "unsearchable"})
		c.page(t, map[string]any{"query": "Candidate"}, "İ-2", "İ-1")
		c.page(t, map[string]any{"query": "Candidate", "source": selected.refs[0], "purpose": "parent"}, "İ-2")
		capped := c.page(t, map[string]any{"query": "Candidate", "limit": 1}, "İ-2")
		if !capped.cut || capped.continuation != nil || capped.data["total"] != nil {
			t.Fatal("search fabricated a total or next page")
		}
		d, _, bad := mcpToolHTTP(t, e.router, c.token, c.edition, "get_issue", map[string]any{"issue": selected.refs[0]})
		if bad || d["data"].(map[string]any)["key"] != "İ-1" {
			t.Fatal("candidate ref retargeted")
		}
	}
	verify()
	hidden := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Other", "I")
	w.makeMember(t, "bob", hidden, shared.RoleMember)
	w.newWorkItemIn(t, hidden, `{"name":"Candidate"}`)
	c.edition = "2025-11-25"
	verify()
}

func TestMCPFindArchiveAndInvalidFilters(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	id := w.newWorkItemBy(t, "bob", w.web, fmt.Sprintf(`{"name":"Archived","state_id":%q}`, w.done))
	w.send(t, "alice", http.MethodPost, "/api/v0/issues/"+id.String()+"/archive", "", 200)
	c := findClient{e, e.readToken(t, w.ids["bob"], w.acme, w.web), "2026-07-28"}
	archived := map[string]any{"filters": map[string]any{"archived": true}, "project": "WEB"}
	c.page(t, archived, "WEB-1")
	empty := mcpToolRequest(t, c.rig.router, c.token, c.edition, "find_issues", map[string]any{"filters": map[string]any{}, "limit": 1})
	if empty.Code != http.StatusBadRequest || !strings.Contains(empty.Body.String(), "filters") || !strings.Contains(empty.Body.String(), "-32602") {
		t.Error("empty filter error must identify the invalid field without changing protocol status")
	}
	for i, bad := range []map[string]any{
		{"query": "x", "purpose": "relation"}, {"query": "x", "source": "WEB-1"},
		{"filters": map[string]any{"cycle": "none"}}, {"filters": map[string]any{"archived": true}},
		{"filters": map[string]any{"open": true, "state_group": "completed"}},
		{"filters": map[string]any{"due": []string{"none", "2027-01-31"}}},
		{"filters": map[string]any{"due": "2027-02-31"}},
		{"query": "x", "limit": 26},
	} {
		t.Run(fmt.Sprintf("combination-%d", i), func(t *testing.T) { c.unsupported(t, bad) })
	}
	for i, bad := range []map[string]any{
		{"query": "x", "filters": map[string]any{"open": true}},
		{"filters": map[string]any{"priority": "high,urgent"}},
		{"filters": map[string]any{"priority": []string{}}},
		{"filters": map[string]any{"priority": []string{"low", "low"}}},
		{"filters": map[string]any{"open": "true"}},
		{"filters": map[string]any{"group_by": "state_id"}},
		{"profile": map[string]any{"person": "me", "relation": "unknown"}},
	} {
		t.Run(fmt.Sprintf("schema-%d", i), func(t *testing.T) { c.invalid(t, bad) })
	}
	member := queryIDs(t, w.pool, "SELECT id FROM project_members WHERE project_id=$1 AND member_id=$2", w.web, w.ids["bob"])[0]
	w.send(t, "alice", http.MethodPatch, "/api/v0/project-members/"+member.String(), `{"role":5}`, 200)
	c.invalid(t, archived)
	d, _, bad := mcpToolHTTP(t, e.router, c.token, c.edition, "get_issue", map[string]any{"issue": "WEB-1"})
	if bad || d["data"].(map[string]any)["archived"] != true {
		t.Fatal("archive listing permission incorrectly gates known-item read")
	}
}
