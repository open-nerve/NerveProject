package httpadapter_test

import (
	"context"
	"encoding/json"
	"net/http"
	"reflect"
	"slices"
	"testing"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// fakeListLabels is listLabels: each call is recorded as "caller id"; it
// answers list, or err.
type fakeListLabels struct {
	calls []string
	list  []domain.Label
	err   error
}

func (f *fakeListLabels) Execute(ctx context.Context, projectID uuid.UUID) ([]domain.Label, error) {
	f.calls = append(f.calls, accounts.Caller(ctx)+" "+projectID.String())
	return f.list, f.err
}

// fakeCreateLabel is createLabel: each call is recorded as "caller id",
// with what it got; it answers answer, or err.
type fakeCreateLabel struct {
	calls  []string
	got    []domain.LabelCreate
	answer domain.Label
	err    error
}

func (f *fakeCreateLabel) Execute(ctx context.Context, projectID uuid.UUID, in domain.LabelCreate) (domain.Label, error) {
	f.calls = append(f.calls, accounts.Caller(ctx)+" "+projectID.String())
	f.got = append(f.got, in)
	return f.answer, f.err
}

// fakeUpdateLabel is updateLabel: each call is recorded as "caller id",
// with what it got; it answers answer, or err.
type fakeUpdateLabel struct {
	calls  []string
	got    []domain.LabelPatch
	answer domain.Label
	err    error
}

func (f *fakeUpdateLabel) Execute(ctx context.Context, id uuid.UUID, p domain.LabelPatch) (domain.Label, error) {
	f.calls = append(f.calls, accounts.Caller(ctx)+" "+id.String())
	f.got = append(f.got, p)
	return f.answer, f.err
}

// web's labels as the use cases answer them: Bug at the top, with a color;
// UI under it, without one, at a sort order with a fraction.
var (
	webBugLabel = domain.Label{ID: uuid.MustParse("0199a2b4-0000-7000-8000-0000000000d1"), WorkspaceID: acmeID, ProjectID: webID, Name: "Bug",
		Color: "#FF0000", SortOrder: 65535, CreatedAt: created, UpdatedAt: created}
	webUILabel = domain.Label{ID: uuid.MustParse("0199a2b4-0000-7000-8000-0000000000d2"), WorkspaceID: acmeID, ProjectID: webID,
		ParentID: &webBugLabel.ID, Name: "UI", SortOrder: 75535.5, CreatedAt: created, UpdatedAt: created.Add(1)}
	webBugLabelJSON = `{"color":"#FF0000","created_at":"2026-10-01T10:00:00.123456Z","id":"0199a2b4-0000-7000-8000-0000000000d1","name":"Bug",` +
		`"parent_id":null,"project_id":"0199a2b4-0000-7000-8000-0000000000a1","sort_order":65535,"updated_at":"2026-10-01T10:00:00.123456Z",` +
		`"workspace_id":"0199a2b4-0000-7000-8000-00000000000a"}`
	webUILabelJSON = `{"color":"","created_at":"2026-10-01T10:00:00.123456Z","id":"0199a2b4-0000-7000-8000-0000000000d2","name":"UI",` +
		`"parent_id":"0199a2b4-0000-7000-8000-0000000000d1","project_id":"0199a2b4-0000-7000-8000-0000000000a1","sort_order":75535.5,` +
		`"updated_at":"2026-10-01T10:00:00.123456001Z","workspace_id":"0199a2b4-0000-7000-8000-00000000000a"}`
)

// The answers of the label operations, as the contract declares them.
const (
	labelNameTakenJSON = `{"status":409,"code":"project.label_name_taken","title":"Conflict",` +
		`"detail":"A label of the project has this name, in this case or another."}`
	labelNotFoundJSON = `{"status":404,"code":"project.label_not_found","title":"Not Found",` +
		`"detail":"The label does not exist, or you cannot see its project."}`
	parentRefusedJSON = `{"status":422,"code":"validation_failed","title":"Unprocessable Entity","detail":"The request has invalid values.",` +
		`"errors":[{"field":"parent_id","code":"not_allowed","message":"must be a label without a parent: labels have two levels"}]}`
)

// parentRefused is the use case's refusal of a parent with a parent of its
// own, as parentRefusedJSON answers it.
var parentRefused = shared.Invalid(shared.FieldError{Field: "parent_id", Code: shared.FieldNotAllowed,
	Message: "must be a label without a parent: labels have two levels"})

// GET goes to the use case for the caller and the path's project; the
// answer is 200 with its list, in its order, every field of each label,
// and [] for none. Its refusals and its failure, as the contract declares
// them.
func TestListLabels(t *testing.T) {
	path := "/api/v0/projects/" + webID.String() + "/labels"
	for _, tt := range []struct {
		list []domain.Label
		want string
	}{{[]domain.Label{webUILabel, webBugLabel}, `{"data":[` + webUILabelJSON + `,` + webBugLabelJSON + `]}`}, {nil, `{"data":[]}`}} {
		list := &fakeListLabels{list: tt.list}
		h := newServer(t, httpadapter.UseCases{ListLabels: list})
		if res, body := apitest.Do(t, h, apitest.Request(http.MethodGet, path, "bob", "")); res.StatusCode != http.StatusOK || body != tt.want+"\n" {
			t.Errorf("GET = %d %s, want 200 %s", res.StatusCode, body, tt.want)
		}
		if want := []string{"bob " + webID.String()}; !slices.Equal(list.calls, want) {
			t.Errorf("calls = %q, want %q", list.calls, want)
		}
	}
	for _, tt := range []struct {
		err    error
		status int
		want   string
	}{
		{domain.ErrNotFound, http.StatusNotFound, projectNotFoundJSON},
		{shared.Forbidden(), http.StatusForbidden, forbiddenJSON},
		{errGone, http.StatusInternalServerError, internalErrorJSON},
	} {
		t.Run(tt.err.Error(), func(t *testing.T) {
			h := newServer(t, httpadapter.UseCases{ListLabels: &fakeListLabels{err: tt.err}})
			if res, body := apitest.Do(t, h, apitest.Request(http.MethodGet, path, "alice", "")); res.StatusCode != tt.status || body != tt.want+"\n" {
				t.Errorf("GET = %d %s, want %d %s", res.StatusCode, body, tt.status, tt.want)
			}
		})
	}
}

// POST goes to the use case for the caller and the path's project, with
// the body's fields: the color empty and the parent nil when not given;
// the answer is 201 with the label the use case answers, its parent's id,
// or null at the top.
func TestCreateLabel(t *testing.T) {
	path := "/api/v0/projects/" + webID.String() + "/labels"
	for _, tt := range []struct {
		body   string
		want   domain.LabelCreate
		answer domain.Label
		json   string
	}{
		{`{"name":"UI","color":"#F59E0B","parent_id":"0199a2b4-0000-7000-8000-0000000000d1"}`,
			domain.LabelCreate{Name: "UI", Color: "#F59E0B", ParentID: &webBugLabel.ID}, webUILabel, webUILabelJSON},
		{`{"name":"Bug"}`, domain.LabelCreate{Name: "Bug"}, webBugLabel, webBugLabelJSON},
	} {
		t.Run("POST "+tt.body, func(t *testing.T) {
			create := &fakeCreateLabel{answer: tt.answer}
			h := newServer(t, httpadapter.UseCases{CreateLabel: create})
			if res, body := apitest.Do(t, h, apitest.Request(http.MethodPost, path, "alice", tt.body)); res.StatusCode != http.StatusCreated || body != tt.json+"\n" {
				t.Errorf("POST %s = %d %s, want 201 %s", tt.body, res.StatusCode, body, tt.json)
			}
			if want := []string{"alice " + webID.String()}; !slices.Equal(create.calls, want) || !reflect.DeepEqual(create.got,
				[]domain.LabelCreate{tt.want}) {
				t.Errorf("POST %s: calls %q with %+v; want %q with %+v", tt.body, create.calls, create.got, want, tt.want)
			}
		})
	}
}

// A body without its name, with a field it may not have (a parent named
// so, or a sort order, which the project gives: M3 design 4.10), a field
// of another type, or a parent that is null or no id: refused as
// bad_request before the use case.
func TestCreateLabelHoldsTheBodyToItsStructure(t *testing.T) {
	create := &fakeCreateLabel{}
	h := newServer(t, httpadapter.UseCases{CreateLabel: create})
	for _, body := range []string{`{}`, `{"color":"#000"}`, `{"name":"A","parent":"0199a2b4-0000-7000-8000-0000000000d1"}`, `{"name":1}`,
		`{"name":"A","sort_order":1}`, `{"name":"A","parent_id":null}`, `{"name":"A","parent_id":"Bug"}`} {
		t.Run("POST "+body, func(t *testing.T) {
			res, got := apitest.Do(t, h, apitest.Request(http.MethodPost, "/api/v0/projects/"+webID.String()+"/labels", "alice", body))
			var problem struct{ Code string }
			if err := json.Unmarshal([]byte(got), &problem); err != nil || res.StatusCode != http.StatusBadRequest || problem.Code != "bad_request" {
				t.Errorf("POST %s = %d %s, want 400 bad_request", body, res.StatusCode, got)
			}
		})
	}
	if len(create.calls) != 0 {
		t.Errorf("the use case got %q, want nothing", create.calls)
	}
}

// The use case's refusals, as the contract declares them, and its failure.
func TestCreateLabelRefusals(t *testing.T) {
	for _, tt := range []struct {
		name   string
		err    error
		status int
		want   string
	}{
		{"a parent refused", parentRefused, http.StatusUnprocessableEntity, parentRefusedJSON},
		{"no project", domain.ErrNotFound, http.StatusNotFound, projectNotFoundJSON},
		{"a project member", shared.Forbidden(), http.StatusForbidden, forbiddenJSON},
		{"a name taken", domain.ErrLabelNameTaken, http.StatusConflict, labelNameTakenJSON},
		{"a failure", errGone, http.StatusInternalServerError, internalErrorJSON},
	} {
		t.Run(tt.name, func(t *testing.T) {
			h := newServer(t, httpadapter.UseCases{CreateLabel: &fakeCreateLabel{err: tt.err}})
			res, body := apitest.Do(t, h, apitest.Request(http.MethodPost, "/api/v0/projects/"+webID.String()+"/labels", "alice", `{"name":"Bug"}`))
			if res.StatusCode != tt.status || body != tt.want+"\n" {
				t.Errorf("POST = %d %s, want %d %s", res.StatusCode, body, tt.status, tt.want)
			}
		})
	}
}

// PATCH goes to the use case for the caller and the path's label, with the
// fields the body gives and nil for each it does not; a parent given as
// null is set, to none; the answer is 200 with the label the use case
// answers.
func TestUpdateLabel(t *testing.T) {
	path := "/api/v0/labels/" + webUILabel.ID.String()
	for _, tt := range []struct {
		body string
		want domain.LabelPatch
	}{
		{`{}`, domain.LabelPatch{}},
		{`{"name":"UI","color":"","parent_id":"0199a2b4-0000-7000-8000-0000000000d1","sort_order":75535.5}`,
			domain.LabelPatch{Name: ptr("UI"), Color: ptr(""), SetParent: true, ParentID: &webBugLabel.ID, SortOrder: ptr(75535.5)}},
		{`{"parent_id":null}`, domain.LabelPatch{SetParent: true}},
	} {
		t.Run("PATCH "+tt.body, func(t *testing.T) {
			update := &fakeUpdateLabel{answer: webUILabel}
			h := newServer(t, httpadapter.UseCases{UpdateLabel: update})
			if res, body := apitest.Do(t, h, apitest.Request(http.MethodPatch, path, "alice", tt.body)); res.StatusCode != http.StatusOK || body != webUILabelJSON+"\n" {
				t.Errorf("PATCH %s = %d %s, want 200 %s", tt.body, res.StatusCode, body, webUILabelJSON)
			}
			if want := []string{"alice " + webUILabel.ID.String()}; !slices.Equal(update.calls, want) || !reflect.DeepEqual(update.got,
				[]domain.LabelPatch{tt.want}) {
				t.Errorf("PATCH %s: calls %q with %+v; want %q with %+v", tt.body, update.calls, update.got, want, tt.want)
			}
		})
	}
}

// A body with a field it may not have, a field of another type, a null
// other than the parent's, or a parent that is no id: refused as
// bad_request before the use case.
func TestUpdateLabelHoldsTheBodyToItsStructure(t *testing.T) {
	update := &fakeUpdateLabel{}
	h := newServer(t, httpadapter.UseCases{UpdateLabel: update})
	for _, body := range []string{`{"project_id":"0199a2b4-0000-7000-8000-0000000000a1"}`, `{"name":1}`, `{"sort_order":"1"}`, `{"name":null}`,
		`{"color":null}`, `{"sort_order":null}`, `{"parent_id":"Bug"}`} {
		t.Run("PATCH "+body, func(t *testing.T) {
			res, got := apitest.Do(t, h, apitest.Request(http.MethodPatch, "/api/v0/labels/"+webUILabel.ID.String(), "alice", body))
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
func TestUpdateLabelRefusals(t *testing.T) {
	for _, tt := range []struct {
		name   string
		err    error
		status int
		want   string
	}{
		{"a parent refused", parentRefused, http.StatusUnprocessableEntity, parentRefusedJSON},
		{"no label", domain.ErrLabelNotFound, http.StatusNotFound, labelNotFoundJSON},
		{"a project member", shared.Forbidden(), http.StatusForbidden, forbiddenJSON},
		{"a name taken", domain.ErrLabelNameTaken, http.StatusConflict, labelNameTakenJSON},
		{"a failure", errGone, http.StatusInternalServerError, internalErrorJSON},
	} {
		t.Run(tt.name, func(t *testing.T) {
			h := newServer(t, httpadapter.UseCases{UpdateLabel: &fakeUpdateLabel{err: tt.err}})
			res, body := apitest.Do(t, h, apitest.Request(http.MethodPatch, "/api/v0/labels/"+webUILabel.ID.String(), "alice", `{"name":"UI"}`))
			if res.StatusCode != tt.status || body != tt.want+"\n" {
				t.Errorf("PATCH = %d %s, want %d %s", res.StatusCode, body, tt.status, tt.want)
			}
		})
	}
}

// DELETE goes to the use case for the caller and the path's label, and
// answers 204 with no body; the use case's refusals, as the contract
// declares them, and its failure.
func TestDeleteLabel(t *testing.T) {
	remove := &fakeDelete{}
	h := newServer(t, httpadapter.UseCases{DeleteLabel: remove})
	path := "/api/v0/labels/" + webBugLabel.ID.String()
	if res, body := apitest.Do(t, h, apitest.Request(http.MethodDelete, path, "alice", "")); res.StatusCode != http.StatusNoContent || body != "" {
		t.Errorf("DELETE = %d %q, want 204 and no body", res.StatusCode, body)
	}
	if want := []string{"alice " + webBugLabel.ID.String()}; !slices.Equal(remove.calls, want) {
		t.Errorf("calls = %q, want %q", remove.calls, want)
	}
	for _, tt := range []struct {
		name   string
		err    error
		status int
		want   string
	}{
		{"no label", domain.ErrLabelNotFound, http.StatusNotFound, labelNotFoundJSON},
		{"a project member", shared.Forbidden(), http.StatusForbidden, forbiddenJSON},
		{"a failure", errGone, http.StatusInternalServerError, internalErrorJSON},
	} {
		t.Run(tt.name, func(t *testing.T) {
			h := newServer(t, httpadapter.UseCases{DeleteLabel: &fakeDelete{err: tt.err}})
			if res, body := apitest.Do(t, h, apitest.Request(http.MethodDelete, path, "alice", "")); res.StatusCode != tt.status || body != tt.want+"\n" {
				t.Errorf("DELETE = %d %s, want %d %s", res.StatusCode, body, tt.status, tt.want)
			}
		})
	}
}
