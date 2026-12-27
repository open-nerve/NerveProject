package httpadapter_test

import (
	"encoding/json"
	"net/http"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// PATCH goes to the use case for the caller and the path's work item, with
// the body's fields, each nil when not given, a list given empty given, a
// date or the parent given null given as none; the answer is 200 with the
// work item the use case answers, as POST shows it.
func TestUpdateIssue(t *testing.T) {
	path := "/api/v0/issues/" + webSeven.ID.String()
	html := "<p>Rich</p>"
	sortValue, zero := 1.0, 0.0
	name, high, none := " Mend ", domain.PriorityHigh, []uuid.UUID{}
	for _, tt := range []struct {
		body string
		want domain.IssuePatch
	}{
		{`{"name":" Mend ","state_id":"0199a2b4-0000-7000-8000-0000000000c1","priority":"high",` +
			`"assignee_ids":["0199a2b4-0000-7000-8000-000000000002"],"label_ids":["0199a2b4-0000-7000-8000-0000000000d1"]}`,
			domain.IssuePatch{Name: &name, StateID: &stateID, Priority: &high, AssigneeIDs: &[]uuid.UUID{bobID}, LabelIDs: &[]uuid.UUID{bugID}}},
		{`{}`, domain.IssuePatch{}},
		{`{"sort_order":1}`, domain.IssuePatch{SortOrder: &sortValue}},
		{`{"sort_order":0}`, domain.IssuePatch{SortOrder: &zero}},
		{`{"description_html":"<p>Rich</p>"}`, domain.IssuePatch{DescriptionHTML: &html}},
		{`{"assignee_ids":[],"label_ids":[]}`, domain.IssuePatch{AssigneeIDs: &none, LabelIDs: &none}},
		{`{"add_assignee_ids":["0199a2b4-0000-7000-8000-000000000002"],"remove_assignee_ids":[],"add_label_ids":[],` +
			`"remove_label_ids":["0199a2b4-0000-7000-8000-0000000000d1"]}`,
			domain.IssuePatch{AddAssigneeIDs: &[]uuid.UUID{bobID}, RemoveAssigneeIDs: &none, AddLabelIDs: &none, RemoveLabelIDs: &[]uuid.UUID{bugID}}},
		{`{"start_date":"2026-10-12","target_date":null}`, domain.IssuePatch{SetStartDate: true, StartDate: &startDay, SetTargetDate: true}},
		{`{"start_date":null,"target_date":"2026-10-19"}`, domain.IssuePatch{SetStartDate: true, SetTargetDate: true, TargetDate: &targetDay}},
		{`{"parent_id":"0199a2b4-0000-7000-8000-0000000000e6"}`, domain.IssuePatch{SetParentID: true, ParentID: &webSixID}},
		{`{"parent_id":null}`, domain.IssuePatch{SetParentID: true}},
	} {
		t.Run("PATCH "+tt.body, func(t *testing.T) {
			update := &fakeUpdate{answer: webSeven}
			res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{UpdateIssue: update}), apitest.Request(http.MethodPatch, path, "alice", tt.body))
			if res.StatusCode != http.StatusOK || body != webSevenDetailJSON+"\n" {
				t.Errorf("PATCH %s = %d %s, want 200 %s", tt.body, res.StatusCode, body, webSevenDetailJSON)
			}
			if want := []string{aliceID.String() + " " + webSeven.ID.String()}; !slices.Equal(update.calls, want) ||
				!reflect.DeepEqual(update.got, []domain.IssuePatch{tt.want}) {
				t.Errorf("PATCH %s: calls %q with %+v; want %q with %+v", tt.body, update.calls, update.got, want, tt.want)
			}
		})
	}
}

// A body with a generated number, null for a nonnullable
// field (including description_html), a value of the wrong type, an invalid
// id, or a date that is no day or includes a time is refused as bad_request
// before the use case.
func TestUpdateIssueHoldsTheBodyToItsStructure(t *testing.T) {
	update := &fakeUpdate{}
	h := newServer(t, httpadapter.UseCases{UpdateIssue: update})
	for _, body := range []string{`{"sequence_id":3}`, `{"sort_order":null}`, `{"sort_order":"1"}`, `{"sort_order":false}`, `{"description_html":null}`,
		`{"name":null}`, `{"state_id":null}`, `{"assignee_ids":null}`, `{"name":1}`, `{"state_id":"Backlog"}`, `{"assignee_ids":"bob"}`,
		`{"add_assignee_ids":null}`, `{"remove_label_ids":["Bug"]}`, `{"add_module_ids":"Auth"}`,
		`{"label_ids":["Bug"]}`, `{"parent_id":"WEB-6"}`, `{"start_date":"2026-02-30"}`, `{"target_date":"2026-10-19T00:00:00Z"}`} {
		t.Run("PATCH "+body, func(t *testing.T) {
			res, got := apitest.Do(t, h, apitest.Request(http.MethodPatch, "/api/v0/issues/"+webSeven.ID.String(), "alice", body))
			var problem struct{ Code string }
			if err := json.Unmarshal([]byte(got), &problem); err != nil || res.StatusCode != http.StatusBadRequest || problem.Code != "bad_request" {
				t.Errorf("PATCH %s = %d %s, want 400 bad_request", body, res.StatusCode, got)
			}
		})
	}
	if len(update.calls) != 0 {
		t.Errorf("the use case got %q, want nothing", update.calls)
	}
}

// The use case's refusals, as the contract declares them, and its failure.
func TestUpdateIssueRefusals(t *testing.T) {
	for _, tt := range []struct {
		name   string
		err    error
		status int
		want   string
	}{
		{"a label refused", shared.Invalid(domain.UnknownLabel("label_ids", 0)), http.StatusUnprocessableEntity,
			`{"status":422,"code":"validation_failed","title":"Unprocessable Entity","detail":"The request has invalid values.",` +
				`"errors":[{"field":"label_ids[0]","code":"not_allowed","message":"must be a label of the project"}]}`},
		{"no work item", domain.ErrIssueNotFound, http.StatusNotFound,
			`{"status":404,"code":"issue.not_found","title":"Not Found","detail":"The work item does not exist, or you cannot see it."}`},
		{"a project guest", shared.Forbidden(), http.StatusForbidden,
			`{"status":403,"code":"forbidden","title":"Forbidden","detail":"Your role does not allow this."}`},
		{"an archived project", domain.ErrProjectArchived, http.StatusConflict,
			`{"status":409,"code":"project.archived","title":"Conflict","detail":"The project is archived; unarchive it to change it."}`},
		{"an archived work item", domain.ErrIssueArchived, http.StatusConflict,
			`{"status":409,"code":"issue.archived","title":"Conflict","detail":"The work item is archived; unarchive it to change it."}`},
		{"a busy project", shared.ServerBusy(time.Second), http.StatusServiceUnavailable, busy},
		{"a failure", errGone, http.StatusInternalServerError,
			`{"status":500,"code":"internal_error","title":"Internal Server Error"}`},
	} {
		t.Run(tt.name, func(t *testing.T) {
			h := newServer(t, httpadapter.UseCases{UpdateIssue: &fakeUpdate{err: tt.err}})
			res, body := apitest.Do(t, h, apitest.Request(http.MethodPatch, "/api/v0/issues/"+webSeven.ID.String(), "alice", `{"name":"Mend"}`))
			if res.StatusCode != tt.status || body != tt.want+"\n" || tt.want == busy && res.Header.Get("Retry-After") != "1" {
				t.Errorf("PATCH = %d %s, Retry-After %q; want %d %s", res.StatusCode, body, res.Header.Get("Retry-After"), tt.status,
					tt.want)
			}
		})
	}
}
