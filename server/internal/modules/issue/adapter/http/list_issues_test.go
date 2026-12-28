package httpadapter_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"reflect"
	"testing"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type fakeProjectList struct {
	actor, id uuid.UUID
	raw       map[string][]string
	page      app.IssueListPage
	err       error
}

func (f *fakeProjectList) Execute(ctx context.Context, id uuid.UUID, raw map[string][]string) (app.IssueListPage, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return app.IssueListPage{}, err
	}
	f.actor, f.id, f.raw = actor.UserID, id, raw
	if _, err := domain.ParseListQuery(raw, domain.ProjectList, actor.UserID); err != nil {
		return app.IssueListPage{}, err
	}
	return f.page, f.err
}

var projectListPath = "/api/v0/projects/" + webID.String() + "/issues"

func TestIssueListEnvelope(t *testing.T) {
	none, two, three, nine := int64(0), int64(2), int64(3), int64(9)
	row := []domain.IssueSummary{webSeven.IssueSummary, webEight.IssueSummary}
	for _, tt := range []struct {
		name, query string
		page        app.IssueListPage
		want        string
	}{
		{"flat empty", "", app.IssueListPage{}, `{"total":0,"data":[],"next_cursor":null}`},
		{"flat rows", "", app.IssueListPage{Total: 2, Data: row, NextCursor: "next"}, `{"total":2,"data":[` + webSevenJSON + `,` + webEightJSON + `],"next_cursor":"next"}`},
		{"groups empty", "?group_by=priority", app.IssueListPage{Groups: []app.IssueListGroup{}}, `{"total":0,"groups":[]}`},
		{"groups", "?group_by=priority", app.IssueListPage{Total: 2, Groups: []app.IssueListGroup{{Key: "high", Total: 2, Data: row}}}, `{"total":2,"groups":[{"key":"high","total":2,"data":[` + webSevenJSON + `,` + webEightJSON + `],"next_cursor":null}]}`},
		{"lanes empty", "?group_by=priority&sub_group_by=label_id", app.IssueListPage{Groups: []app.IssueListGroup{}, SubgroupTotals: []app.ListTotal{}}, `{"total":0,"groups":[],"subgroup_totals":[]}`},
		{"lanes", "?group_by=priority&sub_group_by=label_id", app.IssueListPage{Total: 2, Groups: []app.IssueListGroup{{Key: "high", Total: 2, Subgroups: []app.IssueListGroup{{Key: "none", Total: 2, Data: row, NextCursor: "next"}}}}, SubgroupTotals: []app.ListTotal{{Key: "none", Total: 2}}}, `{"total":2,"groups":[{"key":"high","total":2,"subgroups":[{"key":"none","total":2,"data":[` + webSevenJSON + `,` + webEightJSON + `],"next_cursor":"next"}]}],"subgroup_totals":[{"key":"none","total":2}]}`},
		{"group continuation", "?group_by=priority&group_key=high", app.IssueListPage{WholeTotal: &none}, `{"total":0,"list_total":0,"data":[],"next_cursor":null}`},
		{"cell continuation", "?group_by=priority&sub_group_by=label_id&group_key=high&sub_group_key=none", app.IssueListPage{Total: 2, WholeTotal: &nine, GroupTotal: &two, SubgroupTotal: &three, Data: row}, `{"total":2,"list_total":9,"group_total":2,"subgroup_total":3,"data":[` + webSevenJSON + `,` + webEightJSON + `],"next_cursor":null}`},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := &fakeProjectList{page: tt.page}
			res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{ListIssues: f}), apitest.Request(http.MethodGet, projectListPath+tt.query, "alice", ""))
			var got, want any
			if json.Unmarshal([]byte(body), &got) != nil || json.Unmarshal([]byte(tt.want), &want) != nil || !reflect.DeepEqual(got, want) || res.StatusCode != 200 || f.actor != aliceID || f.id != webID {
				t.Fatal(res.StatusCode, body, tt.want)
			}
		})
	}
}

// Which parameters the list takes, how often and of which type is the
// contract's, held before the handler (the whole-program tests derive its
// cases); another value the list does not take is the use case's 422 or 400.
func TestIssueListQueryBoundary(t *testing.T) {
	check := func(t *testing.T, path, token string, status int, field, code string) {
		t.Helper()
		f := &fakeProjectList{}
		req := apitest.Request(http.MethodGet, path, token, "")
		before := req.URL.RawQuery
		res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{ListIssues: f}), req)
		var p struct {
			Code   string
			Errors []shared.FieldError
		}
		_ = json.Unmarshal([]byte(body), &p)
		if res.StatusCode != status || req.URL.RawQuery != before {
			t.Fatal(res.StatusCode, body, before, req.URL.RawQuery)
		}
		if field != "" && (len(p.Errors) != 1 || p.Errors[0].Field != field || p.Errors[0].Code != code) {
			t.Fatal(body)
		}
	}
	for _, tt := range []struct {
		query, field, code string
		status             int
	}{
		{"state_id=wrong", "state_id", "not_allowed", 422}, {"start_date=2026-02-30", "start_date[0]", "invalid_format", 422}, {"group_by=project_id", "group_by", "not_allowed", 422}, {"order_by=unknown_count", "order_by", "not_allowed", 422}, {"limit=no", "limit", "invalid_format", 422}, {"limit=0", "limit", "out_of_range", 422}, {"limit=101", "limit", "out_of_range", 422}, {"cursor=bad", "cursor", "invalid_format", 400},
	} {
		t.Run(tt.query, func(t *testing.T) { check(t, projectListPath+"?"+tt.query, "alice", tt.status, tt.field, tt.code) })
	}
	check(t, projectListPath, "", 401, "", "")
	raw := "state_id=" + stateID.String() + "," + webID.String() + "&start_date=2026-10-01..&start_date=..2026-10-20&target_date=2026-10-12&target_date=2026-10-12"
	f := &fakeProjectList{}
	res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{ListIssues: f}), apitest.Request(http.MethodGet, projectListPath+"?"+raw, "alice", ""))
	parsed, _ := url.ParseQuery(raw)
	if res.StatusCode != 200 || !reflect.DeepEqual(f.raw, map[string][]string(parsed)) {
		t.Fatal(res.StatusCode, body, f.raw)
	}
}
func TestListIssuesHTTPRefusals(t *testing.T) {
	for _, tt := range []struct {
		err    error
		status int
	}{{domain.ErrProjectNotFound, 404}, {shared.Forbidden(), 403}, {shared.Invalid(shared.FieldError{Field: "priority", Code: "not_allowed", Message: "is not allowed for this list"}), 422}, {errGone, 500}} {
		f := &fakeProjectList{err: tt.err}
		res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{ListIssues: f}), apitest.Request(http.MethodGet, projectListPath, "alice", ""))
		if res.StatusCode != tt.status {
			t.Fatal(res.StatusCode, body)
		}
	}
}
