package httpadapter_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"reflect"
	"strings"
	"testing"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type fakeMemberList struct {
	actor, id uuid.UUID
	slug      string
	raw       map[string][]string
	page      app.IssueListPage
	err       error
}

func (f *fakeMemberList) Execute(ctx context.Context, slug string, id uuid.UUID, raw map[string][]string) (app.IssueListPage, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return app.IssueListPage{}, err
	}
	f.actor, f.id, f.raw, f.slug = actor.UserID, id, raw, slug
	if _, err := domain.ParseListQuery(raw, domain.MemberList, actor.UserID); err != nil {
		return app.IssueListPage{}, err
	}
	return f.page, f.err
}

var memberListPath = "/api/v0/workspaces/acme/members/" + webID.String() + "/issues"

func TestMemberIssueListEnvelope(t *testing.T) {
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
		{"group continuation", "?group_by=priority&group_key=high", app.IssueListPage{}, `{"total":0,"data":[],"next_cursor":null}`},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := &fakeMemberList{page: tt.page}
			res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{ListMemberIssues: f}), apitest.Request(http.MethodGet, memberListPath+"?relation=assigned&"+strings.TrimPrefix(tt.query, "?"), "alice", ""))
			var got, want any
			if json.Unmarshal([]byte(body), &got) != nil || json.Unmarshal([]byte(tt.want), &want) != nil || !reflect.DeepEqual(got, want) || res.StatusCode != 200 || f.actor != aliceID || f.id != webID || f.slug != "acme" {
				t.Fatal(res.StatusCode, body, tt.want)
			}
		})
	}
}

// Which parameters the list takes, how often and of which type is the
// contract's, held before the handler (the whole-program tests derive its
// cases); another value the list does not take is the use case's 422 or 400.
func TestMemberIssueListQueryBoundary(t *testing.T) {
	check := func(t *testing.T, path, token string, status int, field, code string) {
		t.Helper()
		f := &fakeMemberList{}
		req := apitest.Request(http.MethodGet, path, token, "")
		before := req.URL.RawQuery
		res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{ListMemberIssues: f}), req)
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
		{"project_id=wrong", "project_id", "not_allowed", 422}, {"start_date=2026-02-30", "start_date[0]", "invalid_format", 422}, {"group_by=assignee_id", "group_by", "not_allowed", 422}, {"order_by=unknown_count", "order_by", "not_allowed", 422}, {"limit=no", "limit", "invalid_format", 422}, {"limit=0", "limit", "out_of_range", 422}, {"limit=101", "limit", "out_of_range", 422}, {"cursor=bad", "cursor", "invalid_format", 400},
		{"group_key=high", "group_key", "not_allowed", 422},
	} {
		t.Run(tt.query, func(t *testing.T) {
			check(t, memberListPath+"?relation=assigned&"+tt.query, "alice", tt.status, tt.field, tt.code)
		})
	}
	check(t, memberListPath+"?relation=assigned", "", 401, "", "")
	check(t, memberListPath, "alice", 400, "relation", "required")
	check(t, memberListPath+"?relation=other", "alice", 422, "relation", "not_allowed")

	raw := "relation=assigned&project_id=" + stateID.String() + "," + webID.String() + "&start_date=2026-10-01..&start_date=..2026-10-20&target_date=2026-10-12&target_date=2026-10-12"
	f := &fakeMemberList{}
	res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{ListMemberIssues: f}), apitest.Request(http.MethodGet, memberListPath+"?"+raw, "alice", ""))
	parsed, _ := url.ParseQuery(raw)
	if res.StatusCode != 200 || !reflect.DeepEqual(f.raw, map[string][]string(parsed)) {
		t.Fatal(res.StatusCode, body, f.raw)
	}
}
func TestListMemberIssuesHTTPRefusals(t *testing.T) {
	for _, tt := range []struct {
		err    error
		status int
	}{{domain.ErrWorkspaceNotFound, 404}, {domain.ErrMemberNotFound, 404}, {shared.Forbidden(), 403}, {shared.Invalid(shared.FieldError{Field: "priority", Code: "not_allowed", Message: "is not allowed for this list"}), 422}, {errGone, 500}} {
		f := &fakeMemberList{err: tt.err}
		res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{ListMemberIssues: f}), apitest.Request(http.MethodGet, memberListPath+"?relation=assigned", "alice", ""))
		if res.StatusCode != tt.status {
			t.Fatal(res.StatusCode, body)
		}
	}
}
