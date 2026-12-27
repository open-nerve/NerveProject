package httpadapter_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/url"
	"reflect"
	"slices"
	"strings"
	"testing"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type fakeSearch struct {
	raw  map[string][]string
	slug string
	rows []domain.IssueSummary
	err  error
}

func (f *fakeSearch) Execute(_ context.Context, slug string, raw map[string][]string) ([]domain.IssueSummary, error) {
	f.raw, f.slug = raw, slug
	if _, err := domain.ParseSearchQuery(raw); err != nil {
		return nil, err
	}
	return f.rows, f.err
}

const searchPath = "/api/v0/workspaces/acme/issue-search"

// The complete collection response must not acquire paging or detail fields.
func TestSearchIssuesHTTPCollection(t *testing.T) {
	for _, tc := range []struct {
		name string
		rows []domain.IssueSummary
		want string
	}{
		{"empty", nil, `{"data":[]}`}, {"rows", []domain.IssueSummary{webSeven.IssueSummary, webEight.IssueSummary}, `{"data":[` + webSevenJSON + `,` + webEightJSON + `]}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &fakeSearch{rows: tc.rows}
			raw := "q=Fix&start_date=2026-01-01..&start_date=..2026-02-01&target_date=none"
			res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{SearchIssues: f}), apitest.Request("GET", searchPath+"?"+raw, "alice", ""))
			parsed, _ := url.ParseQuery(raw)
			if res.StatusCode != 200 || body != tc.want+"\n" || f.slug != "acme" || !reflect.DeepEqual(f.raw, map[string][]string(parsed)) {
				t.Fatal(res.StatusCode, body, f.raw)
			}
		})
	}
}

// Every declared own problem code crosses the generated binding/strict chain;
// complete objects also prevent detail leaks and accidental error remapping.
func TestSearchIssuesHTTPRefusals(t *testing.T) {
	for _, tc := range []struct {
		name   string
		err    error
		status int
		body   string
	}{
		{"workspace", domain.ErrWorkspaceNotFound, 404, `{"status":404,"code":"workspace.not_found","title":"Not Found","detail":"The workspace does not exist, or you are not a member of it."}`},
		{"project", domain.ErrProjectNotFound, 404, `{"status":404,"code":"project.not_found","title":"Not Found","detail":"The project does not exist, or you cannot see it."}`},
		{"source", domain.ErrIssueNotFound, 404, `{"status":404,"code":"issue.not_found","title":"Not Found","detail":"The work item does not exist, or you cannot see it."}`},
		{"invalid", shared.Invalid(shared.FieldError{Field: "project_id", Code: "not_allowed", Message: "must match the source issue's project"}), 422, `{"status":422,"code":"validation_failed","title":"Unprocessable Entity","detail":"The request has invalid values.","errors":[{"field":"project_id","code":"not_allowed","message":"must match the source issue's project"}]}`},
		{"internal", errGone, 500, `{"status":500,"code":"internal_error","title":"Internal Server Error"}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{SearchIssues: &fakeSearch{err: tc.err}}), apitest.Request("GET", searchPath, "alice", ""))
			if res.StatusCode != tc.status || body != tc.body+"\n" {
				t.Fatal(res.StatusCode, body, tc.body)
			}
		})
	}
	f := &fakeSearch{}
	res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{SearchIssues: f}), apitest.Request("GET", searchPath, "", ""))
	if res.StatusCode != 401 || f.raw != nil {
		t.Fatal(res.StatusCode, body)
	}
}

// The contract's words of for are the server's: it takes each, and its
// refusal of another names the same ones.
func TestTheContractNamesTheWordsOfFor(t *testing.T) {
	words := apitest.Load(t).ParameterEnum(t, "searchIssues", "for")
	for _, word := range words {
		if _, err := domain.ParseSearchQuery(map[string][]string{"for": {word}, "issue_id": {webSixID.String()}}); err != nil {
			t.Errorf("for=%s is refused: %v", word, err)
		}
	}
	_, err := domain.ParseSearchQuery(map[string][]string{"for": {"another"}})
	want := []shared.FieldError{{Field: "for", Code: shared.FieldNotAllowed, Message: "must be one of " + strings.Join(words, ", ")}}
	var problem *shared.Error
	if !errors.As(err, &problem) || !slices.Equal(problem.Fields, want) {
		t.Errorf("for=another answers %+v; the contract's words want %+v", err, want)
	}
}

func TestSearchIssuesHTTPQueryBoundary(t *testing.T) {
	for _, tc := range []struct{ query, field, code string }{
		{"limit=x", "limit", "invalid_format"}, {"project_id=not-a-uuid", "project_id", "invalid_format"},
		{"start_date=2026-02-30", "start_date[0]", "invalid_format"},
	} {
		t.Run(tc.query, func(t *testing.T) {
			res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{SearchIssues: &fakeSearch{}}), apitest.Request("GET", searchPath+"?"+tc.query, "alice", ""))
			var p struct{ Errors []shared.FieldError }
			if json.Unmarshal([]byte(body), &p) != nil || res.StatusCode != 422 || len(p.Errors) != 1 || p.Errors[0].Field != tc.field || p.Errors[0].Code != tc.code {
				t.Fatal(res.StatusCode, body)
			}
		})
	}
}
