package httpadapter_test

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"testing"
	"time"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type failedDraftList struct{ err error }

func (f failedDraftList) Execute(context.Context, string, *int, *string) (app.DraftPage, error) {
	return app.DraftPage{}, f.err
}

type failedDraftCreate struct{ err error }

func (f failedDraftCreate) Execute(context.Context, string, domain.NewDraft) (domain.Draft, error) {
	return domain.Draft{}, f.err
}

type failedDraftGet struct{ err error }

func (f failedDraftGet) Execute(context.Context, uuid.UUID) (domain.Draft, error) {
	return domain.Draft{}, f.err
}

type failedDraftUpdate struct{ err error }

func (f failedDraftUpdate) Execute(context.Context, uuid.UUID, domain.DraftPatch) (domain.Draft, error) {
	return domain.Draft{}, f.err
}

// Refusals cross the real registered HTTP boundary. Swallowing a use-case
// error, disclosing error internals or losing Retry-After fails this table.
func TestDraftHTTPRefusals(t *testing.T) {
	_, storedShape := (httpadapter.IssueCreatePayloadDecoder{}).DecodeCreatePayload([]byte(`{}`))
	forbidden := shared.Forbidden()
	invalid := shared.Invalid(shared.FieldError{Field: "project_id", Code: shared.FieldNotAllowed, Message: "not a visible project"})
	cases := []struct {
		name   string
		err    error
		status int
		body   string
		ops    []string
	}{

		{"stored shape", storedShape, 400, `{"status":400,"code":"bad_request","title":"Bad Request","detail":"The request body does not match the API description.","errors":[{"field":"name","code":"required","message":"is required"}]}`, []string{"publish"}},
		{"project", domain.ErrProjectNotFound, 404, `{"status":404,"code":"project.not_found","title":"Not Found","detail":"The project does not exist, or you cannot see it."}`, []string{"publish"}},
		{"archived", domain.ErrProjectArchived, 409, `{"status":409,"code":"project.archived","title":"Conflict","detail":"The project is archived; unarchive it to change it."}`, []string{"publish"}},
		{"workspace", domain.ErrWorkspaceNotFound, 404, `{"status":404,"code":"workspace.not_found","title":"Not Found","detail":"The workspace does not exist, or you are not a member of it."}`, []string{"list", "create"}},
		{"missing", domain.ErrDraftNotFound, 404, `{"status":404,"code":"issue.draft_not_found","title":"Not Found","detail":"The draft does not exist, or you cannot see it."}`, []string{"get", "update", "delete", "publish"}},
		{"forbidden", forbidden, 403, `{"status":403,"code":"forbidden","title":"Forbidden","detail":"Your role does not allow this."}`, []string{"list", "create", "get", "update", "delete", "publish"}},
		{"invalid", invalid, 422, `{"status":422,"code":"validation_failed","title":"Unprocessable Entity","detail":"The request has invalid values.","errors":[{"field":"project_id","code":"not_allowed","message":"not a visible project"}]}`, []string{"list", "create", "update", "publish"}},
		{"changed", domain.ErrDraftChanged, 409, `{"status":409,"code":"issue.draft_changed","title":"Conflict","detail":"The draft has changed since. Read it again, then try again."}`, []string{"update", "delete", "publish"}},
		{"busy", shared.ServerBusy(time.Second), 503, busy, []string{"create", "update", "delete", "publish"}},
		{"internal", errGone, 500, `{"status":500,"code":"internal_error","title":"Internal Server Error"}`, []string{"list", "create", "get", "update", "delete", "publish"}},
	}
	for _, tc := range cases {
		for _, op := range tc.ops {
			t.Run(op+"/"+tc.name, func(t *testing.T) {
				uc := httpadapter.UseCases{PublishDraft: &fakeGet{err: tc.err}, ListDrafts: failedDraftList{tc.err}, CreateDraft: failedDraftCreate{tc.err}, GetDraft: failedDraftGet{tc.err}, UpdateDraft: failedDraftUpdate{tc.err}, DeleteDraft: &fakeDelete{err: tc.err}}
				method, path, body := "GET", "/api/v0/workspaces/acme/drafts", ""
				switch op {
				case "create":
					method, body = "POST", `{"payload":{}}`
				case "get":
					path = "/api/v0/drafts/" + webID.String()
				case "update":
					method, path, body = "PATCH", "/api/v0/drafts/"+webID.String(), `{}`
				case "publish":
					method, path = "POST", "/api/v0/drafts/"+webID.String()+"/publish"
				case "delete":
					method, path = "DELETE", "/api/v0/drafts/"+webID.String()
				}
				res, got := apitest.Do(t, newServer(t, uc), apitest.Request(method, path, "alice", body))
				if res.StatusCode != tc.status || got != tc.body+"\n" {
					t.Fatalf("%s = %d %s, want %d %s", op, res.StatusCode, got, tc.status, tc.body)
				}
				if tc.status == 503 && res.Header.Get("Retry-After") != "1" {
					t.Fatal("busy draft lost Retry-After")
				}
			})
		}
	}
}

// A draft holds the body of a createIssue as it was when it was saved. A
// field of it that this nerve cannot read is left out of the answer, and the
// draft's others, and the page's other drafts, are answered as they are:
// neither may go because one value is not of today's form.
func TestADraftWithAnUnreadableFieldIsAnsweredWithoutIt(t *testing.T) {
	at := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	draft := func(payload string) domain.Draft {
		return domain.Draft{ID: webSixID, WorkspaceID: acmeID, CreatedByID: aliceID, Payload: json.RawMessage(payload), CreatedAt: at, UpdatedAt: at}
	}
	shown := func(payload string) string {
		return `{"created_at":"2026-01-02T03:04:05Z","id":"` + webSixID.String() + `","payload":` + payload + `,"project_id":null,"updated_at":"2026-01-02T03:04:05Z","workspace_id":"` +
			acmeID.String() + `"}`
	}
	old := draft(`{"name":"Fix","state_id":7,"assignee_ids":["no one"],"start_date":"tomorrow","priority":"high","description_html":"<p>Steps</p>"}`)
	const readable = `{"description_html":"\u003cp\u003eSteps\u003c/p\u003e","name":"Fix","priority":"high"}`
	page := app.DraftPage{Data: []domain.Draft{draft(`{"name":"First"}`), old, draft(`{}`)}, Total: 3}
	server := newServer(t, httpadapter.UseCases{ListDrafts: draftList{page}, GetDraft: draftGet{old}})
	for path, want := range map[string]string{
		"/api/v0/workspaces/acme/drafts":      `{"data":[` + shown(`{"name":"First"}`) + `,` + shown(readable) + `,` + shown(`{}`) + `],"next_cursor":null,"total":3}`,
		"/api/v0/drafts/" + webSixID.String(): shown(readable),
	} {
		t.Run(path, func(t *testing.T) {
			if res, got := apitest.Do(t, server, apitest.Request("GET", path, "alice", "")); res.StatusCode != 200 || got != want+"\n" {
				t.Errorf("%s = %d %s\nwant 200 %s", path, res.StatusCode, got, want)
			}
		})
	}
}

// What a draft is answered without is logged, one line a draft: which draft and
// which fields, a key that is no field any more among them, never a word of
// what it holds. A draft that reads whole logs nothing.
func TestTheFieldsADraftIsAnsweredWithoutAreLogged(t *testing.T) {
	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, &slog.HandlerOptions{ReplaceAttr: func(_ []string, a slog.Attr) slog.Attr {
		if a.Key == slog.TimeKey || a.Key == "request_id" {
			return slog.Attr{}
		}
		return a
	}}))
	draft := func(id uuid.UUID, payload string) domain.Draft {
		return domain.Draft{ID: id, WorkspaceID: acmeID, CreatedByID: aliceID, Payload: json.RawMessage(payload), CreatedAt: created, UpdatedAt: created}
	}
	old := draft(webSixID, `{"name":"secret name","start_date":"secret day","estimate":"secret points","assignee_ids":["secret one"],"priority":"high"}`)
	page := app.DraftPage{Data: []domain.Draft{draft(bobComment, draftV1), old, draft(bobComment, `{}`)}, Total: 3}
	server := newLoggingServer(t, httpadapter.UseCases{ListDrafts: draftList{page}, GetDraft: draftGet{old}}, logger)
	want := `{"level":"WARN","msg":"draft answered without the fields it cannot read","draft_id":"` + webSixID.String() + `","fields":["assignee_ids","estimate","start_date"]}` + "\n"
	for _, path := range []string{"/api/v0/workspaces/acme/drafts", "/api/v0/drafts/" + webSixID.String()} {
		t.Run(path, func(t *testing.T) {
			logs.Reset()
			if res, body := apitest.Do(t, server, apitest.Request("GET", path, "alice", "")); res.StatusCode != 200 {
				t.Fatalf("%s = %d %s", path, res.StatusCode, body)
			}
			if got := logs.String(); got != want {
				t.Errorf("%s logged\n%swant\n%s", path, got, want)
			}
		})
	}
}

type draftList struct{ page app.DraftPage }

func (l draftList) Execute(context.Context, string, *int, *string) (app.DraftPage, error) {
	return l.page, nil
}

type draftGet struct{ draft domain.Draft }

func (g draftGet) Execute(context.Context, uuid.UUID) (domain.Draft, error) { return g.draft, nil }
