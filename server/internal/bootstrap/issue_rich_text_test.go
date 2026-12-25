package bootstrap

import (
	"net/http"
	"testing"
)

// Postgres stores no NUL character in text: a description or a comment that
// has one is refused by its field, by every write that takes one.
func TestRichTextWithNULIsRefused(t *testing.T) {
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
