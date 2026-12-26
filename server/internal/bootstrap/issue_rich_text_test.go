package bootstrap

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// Postgres stores no NUL character in text: a description or a comment that
// has one is refused by its field, by every write that takes one.
func TestRichTextWithNULIsRefused(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	w.intakeOn(t)
	project := "/api/v0/projects/" + w.web.String()
	item, intake := w.newWorkItem(t), w.submitted(t)
	comment := w.newComment(t, "alice", item)
	for _, tc := range []struct{ operation, method, path, field string }{
		{"createIssue", http.MethodPost, project + "/issues", "description_html"},
		{"submitIntakeIssue", http.MethodPost, project + "/intake-issues", "description_html"},
		{"updateIssue", http.MethodPatch, "/api/v0/issues/" + item.String(), "description_html"},
		{"updateIntakeIssue", http.MethodPatch, intakeItemPath(intake), "description_html"},
		{"createIssueComment", http.MethodPost, commentsOf(item), "comment_html"},
		{"updateIssueComment", http.MethodPatch, commentPath(comment.ID), "comment_html"},
	} {
		t.Run(tc.operation, func(t *testing.T) {
			body := `{"` + tc.field + `":"<p>a\u0000b</p>"}`
			if tc.method == http.MethodPost && tc.field == "description_html" {
				body = `{"name":"NUL","description_html":"<p>a\u0000b</p>"}`
			}
			var problem struct {
				Code   string
				Errors []struct{ Field, Code string }
			}
			decodeAnswer(t, w.send(t, "alice", tc.method, tc.path, body, http.StatusUnprocessableEntity), &problem)
			if problem.Code != "validation_failed" || len(problem.Errors) != 1 || problem.Errors[0].Field != tc.field || problem.Errors[0].Code != "invalid_format" {
				t.Errorf("%+v, want %s refused as invalid_format", problem, tc.field)
			}
		})
	}
}

// The web app's editor takes as long as the square of their number to draw
// images, code blocks, mentions and callouts. Every write that stores a body
// keeps the first 2,000 of them, and of the others only what is in them.
func TestRichTextKeepsOnlySoManyWidgets(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	w.intakeOn(t)
	first := strings.Repeat("<pre>x</pre>", 1999) + "<p>a</p>" + mentionHTML(w.ids["alice"])
	sent := first + `<pre>b</pre><img src="/c"><div data-block-type="callout-component"><p>d</p></div>` + mentionHTML(w.ids["bob"])
	want := first + `b<p>d</p><p>Hello</p>`
	project := "/api/v0/projects/" + w.web.String()
	item, intake := w.newWorkItem(t), w.submitted(t)
	comment := w.newComment(t, "alice", item)
	draft := createDraftHTTP(t, w, "alice", fmt.Sprintf(`{"project_id":%q,"payload":{"name":"Many","description_html":%q}}`, w.web, sent))
	for _, tc := range []struct{ operation, method, path, body, field string }{
		{"createIssue", http.MethodPost, project + "/issues", `{"name":"Many","description_html":%q}`, "description_html"},
		{"submitIntakeIssue", http.MethodPost, project + "/intake-issues", `{"name":"Many","description_html":%q}`, "description_html"},
		{"publishDraft", http.MethodPost, publishPath(draft.ID), "", "description_html"},
		{"updateIssue", http.MethodPatch, "/api/v0/issues/" + item.String(), `{"description_html":%q}`, "description_html"},
		{"updateIntakeIssue", http.MethodPatch, intakeItemPath(intake), `{"description_html":%q}`, "description_html"},
		{"createIssueComment", http.MethodPost, commentsOf(item), `{"comment_html":%q}`, "comment_html"},
		{"updateIssueComment", http.MethodPatch, commentPath(comment.ID), `{"comment_html":%q}`, "comment_html"},
	} {
		t.Run(tc.operation, func(t *testing.T) {
			body, status := tc.body, http.StatusOK
			if body != "" {
				body = fmt.Sprintf(body, sent)
			}
			if tc.method == http.MethodPost {
				status = http.StatusCreated
			}
			var stored map[string]any
			decodeAnswer(t, w.send(t, "alice", tc.method, tc.path, body, status), &stored)
			if got, _ := stored[tc.field].(string); got != want {
				t.Errorf("after the first 1,999 code blocks, it stores\n%s\nwant\n%s", strings.TrimPrefix(got, first), strings.TrimPrefix(want, first))
			}
		})
	}
}
