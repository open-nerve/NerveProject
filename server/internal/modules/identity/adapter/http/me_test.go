package httpadapter_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type fakeUpdateMe struct {
	calls int
	patch domain.UserPatch
	user  domain.User
	err   error
}

func (f *fakeUpdateMe) Execute(_ context.Context, p domain.UserPatch) (domain.User, error) {
	f.calls++
	f.patch = p
	return f.user, f.err
}

type fakeChangePassword struct {
	calls int
	in    app.ChangePasswordInput
	err   error
}

func (f *fakeChangePassword) Execute(_ context.Context, in app.ChangePasswordInput) error {
	f.calls++
	f.in = in
	return f.err
}

type fakeDeactivate struct {
	calls int
	err   error
}

func (f *fakeDeactivate) Execute(context.Context) error {
	f.calls++
	return f.err
}

// patchJSON is a PATCH with the bearer token fakeAuth accepts.
func patchJSON(path, body string) *http.Request {
	req := withToken(httptest.NewRequest(http.MethodPatch, path, strings.NewReader(body)))
	req.Header.Set("Content-Type", "application/json")
	return req
}

// asJSON shows a patch's pointers by what they point to: null for nil.
func asJSON(v any) string {
	out, _ := json.Marshal(v)
	return string(out)
}

// Each field sent reaches the use case; an absent one stays nil.
func TestUpdateMe(t *testing.T) {
	tests := []struct {
		name, body, patch string
	}{
		{"every field", `{"first_name":"Ann","last_name":"Lee","display_name":"annie","user_timezone":"Asia/Shanghai"}`,
			`{"SetAvatar":false,"AvatarAssetID":null,"SetCoverImage":false,"CoverImageAssetID":null,"FirstName":"Ann","LastName":"Lee","DisplayName":"annie","Timezone":"Asia/Shanghai"}`},
		{"a name and the time zone", `{"first_name":"Ann","user_timezone":"Asia/Shanghai"}`,
			`{"SetAvatar":false,"AvatarAssetID":null,"SetCoverImage":false,"CoverImageAssetID":null,"FirstName":"Ann","LastName":null,"DisplayName":null,"Timezone":"Asia/Shanghai"}`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			update := &fakeUpdateMe{user: domain.User{
				ID: userID, Email: "alice@corp.com", FirstName: "Ann", LastName: "Lee", DisplayName: "alice", Timezone: "Asia/Shanghai", CreatedAt: created,
			}}
			req := patchJSON("/api/v0/me", tt.body)
			apitest.Load(t).CheckRequest(t, req)

			res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{UpdateMe: update}), req)

			want := `{"avatar_asset_id":null,"avatar_url":null,"avatar_url_expires_at":null,"cover_image_asset_id":null,"cover_image_url":null,"cover_image_url_expires_at":null,"created_at":"2026-09-25T10:00:00.123456Z","display_name":"alice",` +
				`"email":"alice@corp.com","first_name":"Ann","id":"` + userID.String() + `","last_name":"Lee","user_timezone":"Asia/Shanghai"}` + "\n"
			if res.StatusCode != http.StatusOK || body != want {
				t.Errorf("PATCH /me = %d %s, want 200 %s", res.StatusCode, body, want)
			}
			if got := asJSON(update.patch); got != tt.patch {
				t.Errorf("use case got %s, want %s", got, tt.patch)
			}
		})
	}
}

// The structure is checked before the handler (M2 design 3.11): a null name
// and the e-mail address, which only the administrator changes, are 400 and
// the use case never runs. The use case's problems pass through.
func TestUpdateMeProblems(t *testing.T) {
	tests := []struct {
		name, body string
		err        error
		status     int
		want       string
		ran        bool
	}{
		{"null name", `{"first_name":null}`, nil, 400, `"errors":[{"field":"first_name","code":"invalid_format"`, false},
		{"e-mail address", `{"email":"a@b.co"}`, nil, 400, `"errors":[{"field":"email","code":"not_allowed"`, false},
		{"invalid values", `{"display_name":""}`, shared.Invalid(shared.FieldError{Field: "display_name", Code: shared.FieldTooShort, Message: "must not be empty"}),
			422, `"errors":[{"field":"display_name","code":"too_short"`, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			update := &fakeUpdateMe{err: tt.err}

			res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{UpdateMe: update}), patchJSON("/api/v0/me", tt.body))

			if res.StatusCode != tt.status || !strings.Contains(body, tt.want) {
				t.Errorf("response = %d %s, want %d with %s", res.StatusCode, body, tt.status, tt.want)
			}
			if ran := update.calls == 1; ran != tt.ran {
				t.Errorf("use case ran: %v, want %v", ran, tt.ran)
			}
		})
	}
}

// These errors cross the image port unchanged. The identity HTTP adapter
// depends only on shared errors, not on the asset module's domain package.
func TestUpdateMeImageProblems(t *testing.T) {
	for _, tc := range []struct {
		code   string
		kind   shared.Kind
		status int
	}{
		{"asset.not_found", shared.KindNotFound, 404},
		{"asset.not_uploaded", shared.KindConflict, 409},
		{"asset.bound", shared.KindConflict, 409},
		{"asset.scope_changed", shared.KindConflict, 409},
	} {
		t.Run(tc.code, func(t *testing.T) {
			err := shared.NewError(tc.kind, tc.code, "image port refusal")
			res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{UpdateMe: &fakeUpdateMe{err: err}}), patchJSON("/api/v0/me", `{}`))
			if res.StatusCode != tc.status || !strings.Contains(body, `"code":"`+tc.code+`"`) {
				t.Fatalf("image error changed: %d %s", res.StatusCode, body)
			}
		})
	}
}

func TestChangePassword(t *testing.T) {
	change := &fakeChangePassword{}
	req := withToken(postJSON("/api/v0/me/change-password", `{"current_password":"Tr0ub4dor&3","new_password":"N3w-Passw0rd!"}`))
	apitest.Load(t).CheckRequest(t, req)

	res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{ChangePassword: change}), req)

	want := app.ChangePasswordInput{Current: "Tr0ub4dor&3", New: "N3w-Passw0rd!"}
	if res.StatusCode != http.StatusNoContent || body != "" || change.in != want {
		t.Errorf("POST /me/change-password = %d %q, use case got %+v; want 204 for %+v", res.StatusCode, body, change.in, want)
	}
}

func TestDeactivateMe(t *testing.T) {
	deactivate := &fakeDeactivate{}
	req := withToken(httptest.NewRequest(http.MethodPost, "/api/v0/me/deactivate", nil))
	apitest.Load(t).CheckRequest(t, req)

	res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{Deactivate: deactivate}), req)

	if res.StatusCode != http.StatusNoContent || body != "" || deactivate.calls != 1 {
		t.Errorf("POST /me/deactivate = %d %q after %d calls, want 204 after one", res.StatusCode, body, deactivate.calls)
	}
}

// The use case's refusals are the answer, not 204, as the contract declares
// them (M3 design 3.9, 9.4): a credential revoked since authentication,
// 401; the workspace module's workspace.sole_admin and the project module's
// project.sole_admin, which identity does not import (stand-ins with their
// kind, code and detail), each a 409 of deactivateMe; a failure, 500,
// never another problem. The project module's cascade returns
// project.sole_admin unwrapped, and the workspace module's Deactivator and
// identity's deactivation pass it on as itself; its row is wrapped all the
// same, because the answer is the first *shared.Error in the chain however
// the refusal comes.
func TestDeactivateMeProblems(t *testing.T) {
	workspaceSoleAdmin := shared.NewError(shared.KindConflict, "workspace.sole_admin",
		"The workspace would be left without an admin: its only active admin cannot leave it, and that admin's membership "+
			"cannot end while it has other active members. It must first be given another admin, or be deleted.")
	projectSoleAdmin := shared.NewError(shared.KindConflict, "project.sole_admin",
		"The project would be left without an admin: its only active admin cannot leave it, and that admin's membership cannot "+
			"end while it has other active members. It must first be given another admin, or be deleted.")
	tests := []struct {
		err    error
		status int
		want   string
	}{
		{shared.Unauthenticated(), http.StatusUnauthorized, `{"status":401,"code":"unauthorized","title":"Unauthorized",` +
			`"detail":"Authentication is required."}`},
		{workspaceSoleAdmin, http.StatusConflict, `{"status":409,"code":"workspace.sole_admin","title":"Conflict","detail":"The workspace ` +
			`would be left without an admin: its only active admin cannot leave it, and that admin's membership cannot end ` +
			`while it has other active members. It must first be given another admin, or be deleted."}`},
		{fmt.Errorf("end the member's project memberships: %w", projectSoleAdmin), http.StatusConflict,
			`{"status":409,"code":"project.sole_admin","title":"Conflict","detail":"The project would be left without an admin: its only ` +
				`active admin cannot leave it, and that admin's membership cannot end while it has other active members. It ` +
				`must first be given another admin, or be deleted."}`},
		{errors.New("the database is gone"), http.StatusInternalServerError,
			`{"status":500,"code":"internal_error","title":"Internal Server Error"}`},
	}
	for _, tt := range tests {
		t.Run(tt.err.Error(), func(t *testing.T) {
			req := withToken(httptest.NewRequest(http.MethodPost, "/api/v0/me/deactivate", nil))

			res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{Deactivate: &fakeDeactivate{err: tt.err}}), req)

			if res.StatusCode != tt.status || body != tt.want+"\n" {
				t.Errorf("POST /me/deactivate refused with %v = %d %s, want %d %s", tt.err, res.StatusCode, body, tt.status, tt.want)
			}
		})
	}
}

// The handler exit: every error the use case returns becomes its problem.
func TestChangePasswordProblems(t *testing.T) {
	tests := []struct {
		name       string
		err        error
		status     int
		code       string
		retryAfter string
	}{
		{"weak new password", shared.Invalid(shared.FieldError{Field: "new_password", Code: shared.FieldWeakPassword, Message: "is weak"}),
			422, "validation_failed", ""},
		{"wrong current password", domain.ErrCurrentPasswordIncorrect, 422, "identity.current_password_incorrect", ""},
		{"hashing saturated", shared.ServerBusy(time.Second), 503, "server_busy", "1"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{ChangePassword: &fakeChangePassword{err: tt.err}}),
				withToken(postJSON("/api/v0/me/change-password", `{"current_password":"x","new_password":"y"}`)))

			if res.StatusCode != tt.status || !strings.Contains(body, `"code":"`+tt.code+`"`) || res.Header.Get("Retry-After") != tt.retryAfter {
				t.Errorf("response = %d %s Retry-After %q, want %d %s", res.StatusCode, body, res.Header.Get("Retry-After"), tt.status, tt.code)
			}
		})
	}
}
