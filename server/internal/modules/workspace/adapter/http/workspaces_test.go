package httpadapter_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/workspace/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

var (
	acmeID = uuid.MustParse("0199a2b4-0000-7000-8000-00000000000a")
	betaID = uuid.MustParse("0199a2b4-0000-7000-8000-00000000000b")
	size   = "2-10"
	acme   = domain.Workspace{ID: acmeID, Name: "Acme", Slug: "acme", OrganizationSize: &size, Timezone: "Asia/Shanghai",
		Role: shared.RoleAdmin, TotalMembers: 3, CreatedAt: created, UpdatedAt: created.Add(time.Hour)}
	beta = domain.Workspace{ID: betaID, Name: "Beta", Slug: "beta", Timezone: "UTC", Role: shared.RoleGuest, TotalMembers: 1,
		CreatedAt: created, UpdatedAt: created}
)

const (
	acmeJSON = `{"created_at":"2026-09-29T10:00:00.123456Z","id":"0199a2b4-0000-7000-8000-00000000000a","logo_asset_id":null,"logo_url":null,"logo_url_expires_at":null,` +
		`"name":"Acme","organization_size":"2-10","role":20,"slug":"acme","timezone":"Asia/Shanghai","total_members":3,` +
		`"updated_at":"2026-09-29T11:00:00.123456Z"}`
	betaJSON = `{"created_at":"2026-09-29T10:00:00.123456Z","id":"0199a2b4-0000-7000-8000-00000000000b","logo_asset_id":null,"logo_url":null,"logo_url_expires_at":null,` +
		`"name":"Beta","organization_size":null,"role":5,"slug":"beta","timezone":"UTC","total_members":1,` +
		`"updated_at":"2026-09-29T10:00:00.123456Z"}`
)

// The list is the caller's, as the use case answers it: two callers.
func TestListWorkspacesAnswersTheCallersList(t *testing.T) {
	list := &fakeList{lists: map[string][]domain.Workspace{"alice": {acme, beta}, "bob": nil}}
	h := newServer(t, httpadapter.UseCases{ListWorkspaces: list})
	for token, want := range map[string]string{
		"alice": `{"data":[` + acmeJSON + `,` + betaJSON + `]}` + "\n",
		"bob":   `{"data":[]}` + "\n",
	} {
		t.Run(token, func(t *testing.T) {
			res, body := apitest.Do(t, h, apitest.Request(http.MethodGet, "/api/v0/workspaces", token, ""))
			if res.StatusCode != http.StatusOK || body != want {
				t.Errorf("GET /api/v0/workspaces = %d %s, want 200 %s", res.StatusCode, body, want)
			}
		})
	}
	if want := []string{"alice", "bob"}; !slices.Equal(slices.Sorted(slices.Values(list.calls)), want) {
		t.Errorf("callers = %q, want %q", list.calls, want)
	}
}

// The body becomes the use case's input, the optional fields nil when
// absent; the answer is 201 with the workspace.
func TestCreateWorkspaceAnswers201(t *testing.T) {
	create := &fakeCreate{answer: acme}
	h := newServer(t, httpadapter.UseCases{CreateWorkspace: create})

	res, body := apitest.Do(t, h, apitest.Request(http.MethodPost, "/api/v0/workspaces", "bob",
		`{"name":"Acme","slug":"acme","organization_size":"2-10","timezone":"Asia/Shanghai"}`))
	if res.StatusCode != http.StatusCreated || body != acmeJSON+"\n" {
		t.Errorf("POST = %d %s, want 201 %s", res.StatusCode, body, acmeJSON)
	}
	res, _ = apitest.Do(t, h, apitest.Request(http.MethodPost, "/api/v0/workspaces", "alice", `{"name":"Beta","slug":"beta"}`))
	if res.StatusCode != http.StatusCreated {
		t.Errorf("POST without the optional fields = %d, want 201", res.StatusCode)
	}

	zone := "Asia/Shanghai"
	want := []domain.NewWorkspace{{Name: "Acme", Slug: "acme", OrganizationSize: &size, Timezone: &zone}, {Name: "Beta", Slug: "beta"}}
	if len(create.got) != 2 || !sameInput(create.got[0], want[0]) || !sameInput(create.got[1], want[1]) {
		t.Errorf("inputs = %+v, want %+v", create.got, want)
	}
	if !slices.Equal(create.callers, []string{"bob", "alice"}) {
		t.Errorf("callers = %q, want bob, then alice", create.callers)
	}
}

func sameInput(a, b domain.NewWorkspace) bool {
	same := func(x, y *string) bool { return (x == nil) == (y == nil) && (x == nil || *x == *y) }
	return a.Name == b.Name && a.Slug == b.Slug && same(a.OrganizationSize, b.OrganizationSize) && same(a.Timezone, b.Timezone)
}

// The use case's refusals, as the contract declares them.
func TestCreateWorkspaceRefusals(t *testing.T) {
	tests := []struct {
		name   string
		err    error
		status int
		want   string
	}{
		{"creation disabled", domain.ErrCreationDisabled, http.StatusForbidden,
			`{"status":403,"code":"workspace.creation_disabled","title":"Forbidden","detail":"Creating workspaces is disabled on this instance."}`},
		{"a reserved slug", shared.Invalid(shared.FieldError{Field: "slug", Code: shared.FieldNotAllowed, Message: "is reserved"}), http.StatusUnprocessableEntity,
			`{"status":422,"code":"validation_failed","title":"Unprocessable Entity","detail":"The request has invalid values.",` +
				`"errors":[{"field":"slug","code":"not_allowed","message":"is reserved"}]}`},
		{"a taken slug", domain.ErrSlugTaken, http.StatusConflict,
			`{"status":409,"code":"workspace.slug_taken","title":"Conflict","detail":"A workspace with this slug exists."}`},
		{"an account deactivated meanwhile", shared.Unauthenticated(), http.StatusUnauthorized,
			`{"status":401,"code":"unauthorized","title":"Unauthorized","detail":"Authentication is required."}`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h := newServer(t, httpadapter.UseCases{CreateWorkspace: &fakeCreate{err: tt.err}})
			res, body := apitest.Do(t, h, apitest.Request(http.MethodPost, "/api/v0/workspaces", "alice", `{"name":"Acme","slug":"acme"}`))
			if res.StatusCode != tt.status || body != tt.want+"\n" {
				t.Errorf("POST = %d %s, want %d %s", res.StatusCode, body, tt.status, tt.want)
			}
		})
	}
}

// An unknown organization size is the domain's to refuse: the body's
// structure is fine, and the use case gets it.
func TestCreateWorkspacePassesAnUnknownSizeToTheUseCase(t *testing.T) {
	create := &fakeCreate{err: shared.Invalid(shared.FieldError{Field: "organization_size", Code: shared.FieldInvalidFormat, Message: "is not a known organization size"})}
	h := newServer(t, httpadapter.UseCases{CreateWorkspace: create})
	res, _ := apitest.Do(t, h, apitest.Request(http.MethodPost, "/api/v0/workspaces", "alice", `{"name":"Acme","slug":"acme","organization_size":"1000+"}`))
	if res.StatusCode != http.StatusUnprocessableEntity || len(create.got) != 1 || create.got[0].OrganizationSize == nil || *create.got[0].OrganizationSize != "1000+" {
		t.Errorf("POST = %d, inputs %+v; want 422 from the use case", res.StatusCode, create.got)
	}
}

// The slug of the path goes to the use case for the caller; a workspace it
// does not find is workspace.not_found.
func TestGetWorkspace(t *testing.T) {
	get := &fakeGet{workspaces: map[string]domain.Workspace{"alice acme": acme, "bob beta": beta}}
	h := newServer(t, httpadapter.UseCases{GetWorkspace: get})
	tests := []struct {
		token, path string
		status      int
		want        string
	}{
		{"alice", "/api/v0/workspaces/acme", http.StatusOK, acmeJSON},
		{"bob", "/api/v0/workspaces/beta", http.StatusOK, betaJSON},
		{"bob", "/api/v0/workspaces/acme", http.StatusNotFound,
			`{"status":404,"code":"workspace.not_found","title":"Not Found","detail":"The workspace does not exist, or you are not a member of it."}`},
	}
	for _, tt := range tests {
		t.Run(tt.token+" "+tt.path, func(t *testing.T) {
			res, body := apitest.Do(t, h, apitest.Request(http.MethodGet, tt.path, tt.token, ""))
			if res.StatusCode != tt.status || body != tt.want+"\n" {
				t.Errorf("%s GET %s = %d %s, want %d %s", tt.token, tt.path, res.StatusCode, body, tt.status, tt.want)
			}
		})
	}
	if want := []string{"alice acme", "bob beta", "bob acme"}; !slices.Equal(get.calls, want) {
		t.Errorf("calls = %q, want %q", get.calls, want)
	}
}

// The body becomes the patch, a field left out nil, for the caller and the
// slug of the path; the answer is 200 with the workspace.
func TestUpdateWorkspace(t *testing.T) {
	update := &fakeUpdate{answer: acme}
	h := newServer(t, httpadapter.UseCases{UpdateWorkspace: update})
	for _, tt := range []struct{ token, path, body string }{
		{"alice", "/api/v0/workspaces/acme", `{"name":"Acme","organization_size":"2-10","timezone":"Asia/Shanghai"}`},
		{"bob", "/api/v0/workspaces/beta", `{"timezone":"UTC"}`},
		{"alice", "/api/v0/workspaces/acme", `{}`},
	} {
		t.Run(tt.token+" "+tt.path+" "+tt.body, func(t *testing.T) {
			res, body := apitest.Do(t, h, apitest.Request(http.MethodPatch, tt.path, tt.token, tt.body))
			if res.StatusCode != http.StatusOK || body != acmeJSON+"\n" {
				t.Errorf("%s PATCH %s %s = %d %s, want 200 %s", tt.token, tt.path, tt.body, res.StatusCode, body, acmeJSON)
			}
		})
	}
	zone, utc := "Asia/Shanghai", "UTC"
	want := []domain.WorkspacePatch{{Name: &acme.Name, OrganizationSize: &size, Timezone: &zone}, {Timezone: &utc}, {}}
	if len(update.got) != len(want) {
		t.Fatalf("patches = %+v, want %+v", update.got, want)
	}
	for i := range want {
		if !samePatch(update.got[i], want[i]) {
			t.Errorf("patch %d = %+v, want %+v", i, update.got[i], want[i])
		}
	}
	if calls := []string{"alice acme", "bob beta", "alice acme"}; !slices.Equal(update.calls, calls) {
		t.Errorf("calls = %q, want %q", update.calls, calls)
	}
}

// The three things a body says of the logo reach the use case apart: another
// one, none, and nothing, which leaves it. The answer names the logo and
// where it is read until when.
func TestUpdateWorkspacesLogo(t *testing.T) {
	logo := uuid.MustParse("0199a2b4-0000-7000-8000-0000000000f1")
	shown := acme
	shown.LogoAssetID, shown.Logo = &logo, &domain.ImageURL{URL: "https://files.example.com/o-1", ExpiresAt: created.Add(2 * time.Hour)}
	shownJSON := strings.Replace(acmeJSON, `"logo_asset_id":null,"logo_url":null,"logo_url_expires_at":null`,
		`"logo_asset_id":"0199a2b4-0000-7000-8000-0000000000f1","logo_url":"https://files.example.com/o-1","logo_url_expires_at":"2026-09-29T12:00:00.123456Z"`, 1)
	for _, tt := range []struct {
		name, body string
		answer     domain.Workspace
		want       domain.WorkspacePatch
		json       string
	}{
		{"another", `{"logo_asset_id":"0199a2b4-0000-7000-8000-0000000000f1"}`, shown, domain.WorkspacePatch{SetLogo: true, LogoAssetID: &logo}, shownJSON},
		{"none", `{"logo_asset_id":null}`, acme, domain.WorkspacePatch{SetLogo: true}, acmeJSON},
		{"nothing", `{}`, shown, domain.WorkspacePatch{}, shownJSON},
	} {
		t.Run(tt.name, func(t *testing.T) {
			update := &fakeUpdate{answer: tt.answer}
			res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{UpdateWorkspace: update}), apitest.Request(http.MethodPatch, "/api/v0/workspaces/acme", "alice", tt.body))
			if res.StatusCode != http.StatusOK || body != tt.json+"\n" {
				t.Errorf("PATCH %s = %d %s, want 200 %s", tt.body, res.StatusCode, body, tt.json)
			}
			if len(update.got) != 1 || !samePatch(update.got[0], tt.want) {
				t.Errorf("patches = %+v, want %+v", update.got, tt.want)
			}
		})
	}
}

func samePatch(a, b domain.WorkspacePatch) bool {
	same := func(x, y *string) bool { return (x == nil) == (y == nil) && (x == nil || *x == *y) }
	return a.SetLogo == b.SetLogo && (a.LogoAssetID == nil) == (b.LogoAssetID == nil) && (a.LogoAssetID == nil || *a.LogoAssetID == *b.LogoAssetID) && same(a.Name, b.Name) && same(a.OrganizationSize, b.OrganizationSize) && same(a.Timezone, b.Timezone)
}

// The use case's refusals, as the contract declares them.
func TestUpdateWorkspaceRefusals(t *testing.T) {
	tests := []struct {
		name   string
		err    error
		status int
		want   string
	}{
		{"invalid values", shared.Invalid(shared.FieldError{Field: "name", Code: shared.FieldTooShort, Message: "must not be empty"}),
			http.StatusUnprocessableEntity, `{"status":422,"code":"validation_failed","title":"Unprocessable Entity",` +
				`"detail":"The request has invalid values.","errors":[{"field":"name","code":"too_short","message":"must not be empty"}]}`},
		{"not visible", domain.ErrNotFound, http.StatusNotFound,
			`{"status":404,"code":"workspace.not_found","title":"Not Found","detail":"The workspace does not exist, or you are not a member of it."}`},
		{"a member", shared.Forbidden(), http.StatusForbidden,
			`{"status":403,"code":"forbidden","title":"Forbidden","detail":"Your role does not allow this."}`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h := newServer(t, httpadapter.UseCases{UpdateWorkspace: &fakeUpdate{err: tt.err}})
			res, body := apitest.Do(t, h, apitest.Request(http.MethodPatch, "/api/v0/workspaces/acme", "alice", `{"name":""}`))
			if res.StatusCode != tt.status || body != tt.want+"\n" {
				t.Errorf("PATCH = %d %s, want %d %s", res.StatusCode, body, tt.status, tt.want)
			}
		})
	}
}

// The slug never changes: a body that names it is refused before the use
// case, like any field the contract does not have.
func TestUpdateWorkspaceRefusesTheSlug(t *testing.T) {
	update := &fakeUpdate{answer: acme}
	h := newServer(t, httpadapter.UseCases{UpdateWorkspace: update})
	res, body := apitest.Do(t, h, apitest.Request(http.MethodPatch, "/api/v0/workspaces/acme", "alice", `{"name":"Acme","slug":"acme-2"}`))
	if res.StatusCode != http.StatusBadRequest || len(update.calls) != 0 {
		t.Errorf("PATCH with a slug = %d %s, calls %q; want 400 and no call", res.StatusCode, body, update.calls)
	}
}

// DELETE asks the use case for the caller and the slug of the path, and
// answers 204 without a body; its refusals as the contract declares them.
func TestDeleteWorkspace(t *testing.T) {
	del := &fakeDelete{}
	h := newServer(t, httpadapter.UseCases{DeleteWorkspace: del})
	for _, tt := range []struct{ token, path string }{{"alice", "/api/v0/workspaces/acme"}, {"bob", "/api/v0/workspaces/beta"}} {
		t.Run(tt.token+" "+tt.path, func(t *testing.T) {
			if res, body := apitest.Do(t, h, apitest.Request(http.MethodDelete, tt.path, tt.token, "")); res.StatusCode != http.StatusNoContent || body != "" {
				t.Errorf("%s DELETE %s = %d %q, want 204 and no body", tt.token, tt.path, res.StatusCode, body)
			}
		})
	}
	if want := []string{"alice acme", "bob beta"}; !slices.Equal(del.calls, want) {
		t.Errorf("calls = %q, want %q", del.calls, want)
	}
	for _, tt := range []struct {
		err    error
		status int
		want   string
	}{
		{domain.ErrNotFound, http.StatusNotFound,
			`{"status":404,"code":"workspace.not_found","title":"Not Found","detail":"The workspace does not exist, or you are not a member of it."}`},
		{shared.Forbidden(), http.StatusForbidden, `{"status":403,"code":"forbidden","title":"Forbidden","detail":"Your role does not allow this."}`},
	} {
		t.Run(tt.err.Error(), func(t *testing.T) {
			h := newServer(t, httpadapter.UseCases{DeleteWorkspace: &fakeDelete{err: tt.err}})
			if res, body := apitest.Do(t, h, apitest.Request(http.MethodDelete, "/api/v0/workspaces/acme", "alice", "")); res.StatusCode != tt.status || body != tt.want+"\n" {
				t.Errorf("DELETE refused with %v = %d %s, want %d %s", tt.err, res.StatusCode, body, tt.status, tt.want)
			}
		})
	}
}

// The availability, and the reason when the slug is not available; the slug
// of the path arrives unescaped.
func TestCheckWorkspaceSlug(t *testing.T) {
	check := &fakeCheck{reasons: map[string]domain.SlugReason{
		"acme": domain.SlugTaken, "settings": domain.SlugReserved, "my team": domain.SlugInvalid,
	}}
	h := newServer(t, httpadapter.UseCases{CheckSlug: check})
	tests := []struct{ path, want string }{
		{"/api/v0/workspace-slugs/free", `{"available":true}`},
		{"/api/v0/workspace-slugs/acme", `{"available":false,"reason":"taken"}`},
		{"/api/v0/workspace-slugs/settings", `{"available":false,"reason":"reserved"}`},
		{"/api/v0/workspace-slugs/my%20team", `{"available":false,"reason":"invalid"}`},
	}
	for _, tt := range tests {
		t.Run("GET "+tt.path, func(t *testing.T) {
			res, body := apitest.Do(t, h, apitest.Request(http.MethodGet, tt.path, "alice", ""))
			if res.StatusCode != http.StatusOK || body != tt.want+"\n" {
				t.Errorf("GET %s = %d %s, want 200 %s", tt.path, res.StatusCode, body, tt.want)
			}
		})
	}
	if want := []string{"alice free", "alice acme", "alice settings", "alice my team"}; !slices.Equal(check.calls, want) {
		t.Errorf("calls = %q, want %q", check.calls, want)
	}
}

func TestUpdateWorkspaceImageProblems(t *testing.T) {
	for _, tc := range []struct {
		code   string
		kind   shared.Kind
		status int
	}{
		{"asset.not_found", shared.KindNotFound, 404}, {"asset.not_uploaded", shared.KindConflict, 409},
		{"asset.bound", shared.KindConflict, 409}, {"asset.scope_changed", shared.KindConflict, 409},
	} {
		t.Run(tc.code, func(t *testing.T) {
			h := newServer(t, httpadapter.UseCases{UpdateWorkspace: &fakeUpdate{err: shared.NewError(tc.kind, tc.code, "Image refused.")}})
			res, _ := apitest.Do(t, h, apitest.Request(http.MethodPatch, "/api/v0/workspaces/acme", "alice", `{}`))
			if res.StatusCode != tc.status {
				t.Fatalf("%s: %d", tc.code, res.StatusCode)
			}
		})
	}
}
