package app_test

import (
	"context"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// renderWorld is every port of a webhook render at once: the rows it decides on, by id; the Authorizer's answer and
// grant; the work item and the comment the full reads answer; the attachments' count; and the clock. It records each
// call, with its arguments, in order, and fails the one named in fail.
type renderWorld struct {
	rows      map[uuid.UUID]app.WebhookRow
	authErr   error
	grant     shared.Grant
	issue     *domain.Issue
	comment   *domain.Comment
	reactions []domain.CommentReaction
	attached  int64
	now       time.Time
	fail      string
	calls     []string
}

func (w *renderWorld) call(name string, args ...any) error {
	w.calls = append(w.calls, line(name, args...))
	if name == w.fail {
		return errDisk
	}
	return nil
}

func (w *renderWorld) row(name string, id uuid.UUID) (app.WebhookRow, bool, error) {
	if err := w.call(name, id); err != nil {
		return app.WebhookRow{}, false, err
	}
	r, found := w.rows[id]
	return r, found, nil
}

func (w *renderWorld) WebhookIssueRow(_ context.Context, id uuid.UUID) (app.WebhookRow, bool, error) {
	return w.row("WebhookIssueRow", id)
}

func (w *renderWorld) WebhookCommentRow(_ context.Context, id uuid.UUID) (app.WebhookRow, bool, error) {
	return w.row("WebhookCommentRow", id)
}

func (w *renderWorld) Authorize(_ context.Context, actor shared.Actor, action shared.Action, t shared.Target) (shared.Grant, error) {
	if err := w.call("Authorize", actor, action, t.WorkspaceID, t.ProjectID, t.CreatorID); err != nil {
		return shared.Grant{}, err
	}
	return w.grant, w.authErr
}

func (w *renderWorld) GetIssue(_ context.Context, id uuid.UUID) (domain.Issue, bool, error) {
	if err := w.call("GetIssue", id); err != nil || w.issue == nil {
		return domain.Issue{}, false, err
	}
	return *w.issue, true, nil
}

func (w *renderWorld) GetComment(_ context.Context, id uuid.UUID) (domain.Comment, bool, error) {
	if err := w.call("GetComment", id); err != nil || w.comment == nil {
		return domain.Comment{}, false, err
	}
	return *w.comment, true, nil
}

func (w *renderWorld) CommentReactions(_ context.Context, ids []uuid.UUID) ([]domain.CommentReaction, error) {
	return w.reactions, w.call("CommentReactions", ids)
}

func (w *renderWorld) CountIssueAttachments(_ context.Context, ids []uuid.UUID) ([]app.AttachmentCount, error) {
	if err := w.call("CountIssueAttachments", ids); err != nil {
		return nil, err
	}
	return []app.AttachmentCount{{IssueID: ids[0], Count: w.attached}}, nil
}

func (w *renderWorld) Now() time.Time { return w.now }

func (w *renderWorld) render() *app.WebhookRender {
	return app.NewWebhookRender(app.WebhookRenderDeps{Rows: w, Issues: w, Comments: w, Attachments: w, Auth: w, Clock: w})
}

var (
	renderAcme, renderWeb             = uuid.NewV7(), uuid.NewV7()
	renderOwner, renderOther          = uuid.NewV7(), uuid.NewV7()
	renderItem, renderComment         = uuid.NewV7(), uuid.NewV7()
	renderParent, renderTwin          = uuid.NewV7(), uuid.NewV7()
	renderMoment                      = time.Date(2026, 12, 7, 9, 0, 0, 0, time.UTC)
	renderDecision                    = shared.Grant{WorkspaceRole: shared.RoleMember, ProjectRole: shared.RoleMember}
	renderOwnOnly                     = shared.Grant{WorkspaceRole: shared.RoleAdmin, ProjectRole: shared.RoleGuest, OwnOnly: true}
	renderNotVisible, renderForbidden = shared.ErrNotVisible, shared.Forbidden()
)

// renderRow is the row of the work item renderItem, or of the comment renderComment on it, of the project renderWeb,
// created by creator, nil for one not known.
func renderRow(creator *uuid.UUID, deleted bool) app.WebhookRow {
	return app.WebhookRow{WorkspaceID: renderAcme, ProjectID: renderWeb, IssueID: renderItem, CreatedByID: creator, Deleted: deleted}
}

// The decision of a work item's render is the read API's (M8 P2c spec 2.9, M8 design 3.6's table): issue.read for the
// reader alone, on the work item's workspace and project, with its creator; a project he does not see — deleted too,
// which the Authorizer answers so — and a role the rule refuses are hidden; under a grant of only his own work items
// one he did not create, or of a creator not known, is hidden; a row that is not there is hidden, without a decision.
// Deleted, it is judged by its row, the same way, and gone when he would read it. Nothing is read in full but the
// visible one.
func TestAWebhookRenderOfAWorkItemDecidesAsTheReadAPI(t *testing.T) {
	cases := []struct {
		name    string
		row     *app.WebhookRow
		authErr error
		grant   shared.Grant
		want    shared.RenderSeen
	}{
		{name: "visible", row: ptr(renderRow(&renderOther, false)), grant: renderDecision, want: shared.RenderVisible},
		{name: "project not visible, or deleted", row: ptr(renderRow(&renderOther, false)), authErr: renderNotVisible, want: shared.RenderHidden},
		{name: "forbidden: an admin who is no member", row: ptr(renderRow(&renderOther, false)), authErr: renderForbidden,
			grant: shared.Grant{WorkspaceRole: shared.RoleAdmin}, want: shared.RenderHidden},
		{name: "own only, his own", row: ptr(renderRow(&renderOwner, false)), grant: renderOwnOnly, want: shared.RenderVisible},
		{name: "own only, another's", row: ptr(renderRow(&renderOther, false)), grant: renderOwnOnly, want: shared.RenderHidden},
		{name: "own only, a creator not known", row: ptr(renderRow(nil, false)), grant: renderOwnOnly, want: shared.RenderHidden},
		{name: "deleted, readable", row: ptr(renderRow(&renderOther, true)), grant: renderDecision, want: shared.RenderGone},
		{name: "deleted, own only, his own", row: ptr(renderRow(&renderOwner, true)), grant: renderOwnOnly, want: shared.RenderGone},
		{name: "deleted, own only, another's", row: ptr(renderRow(&renderOther, true)), grant: renderOwnOnly, want: shared.RenderHidden},
		{name: "deleted, project not visible", row: ptr(renderRow(&renderOther, true)), authErr: renderNotVisible, want: shared.RenderHidden},
		{name: "deleted, forbidden", row: ptr(renderRow(&renderOther, true)), authErr: renderForbidden, want: shared.RenderHidden},
		{name: "not there, purged too", want: shared.RenderHidden},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			w := &renderWorld{rows: map[uuid.UUID]app.WebhookRow{}, authErr: c.authErr, grant: c.grant, now: renderMoment,
				issue: &domain.Issue{IssueSummary: domain.IssueSummary{ID: renderItem, WorkspaceID: renderAcme, ProjectID: renderWeb, CreatedByID: &renderOther}}}
			if c.row != nil {
				w.rows[renderItem] = *c.row
			}
			got, err := w.render().Issue(context.Background(), renderOwner, renderItem)
			if err != nil || got.Seen != c.want {
				t.Fatalf("Issue = %+v, %v; want seen %d", got, err, c.want)
			}
			wantCalls := []string{line("WebhookIssueRow", renderItem)}
			if c.row != nil {
				creator := uuid.UUID{}
				if c.row.CreatedByID != nil {
					creator = *c.row.CreatedByID
				}
				wantCalls = append(wantCalls, line("Authorize", shared.Actor{UserID: renderOwner}, domain.ActionRead, renderAcme, renderWeb, creator))
			}
			if c.want == shared.RenderVisible {
				wantCalls = append(wantCalls, line("GetIssue", renderItem), line("CountIssueAttachments", []uuid.UUID{renderItem}))
			}
			if !slices.Equal(w.calls, wantCalls) {
				t.Errorf("calls = %q; want %q", w.calls, wantCalls)
			}
			switch c.want {
			case shared.RenderGone:
				if got.ProjectID != renderWeb {
					t.Errorf("gone project = %s; want %s", got.ProjectID, renderWeb)
				}
			case shared.RenderHidden:
				if !reflect.DeepEqual(got, app.RenderedIssue{}) {
					t.Errorf("hidden = %+v; want nothing else", got)
				}
			}
		})
	}
}

// A visible work item is answered as its detail shows it to any reader (M8 P2c spec 2.9, M8 design 3.2): read in
// full, its attachments counted, its intake row as of the clock's moment — a snooze run out is pending and has no
// time — and its parent and the work item its intake row duplicates by their stored ids, which the read API hides from
// a reader of only his own work items; no count of sub-items and no subscription, which are the reader's.
func TestAVisibleWorkItemIsRenderedInFull(t *testing.T) {
	ran := renderMoment.Add(-time.Hour)
	for _, c := range []struct {
		name   string
		intake domain.IntakeFacts
		want   domain.IntakeFacts
	}{
		{name: "snooze run out", intake: domain.IntakeFacts{Status: domain.IntakeSnoozed, SnoozedTill: &ran}, want: domain.IntakeFacts{Status: domain.IntakePending}},
		{name: "duplicate", intake: domain.IntakeFacts{Status: domain.IntakeDuplicate, DuplicateToID: &renderTwin},
			want: domain.IntakeFacts{Status: domain.IntakeDuplicate, DuplicateToID: &renderTwin}},
	} {
		t.Run(c.name, func(t *testing.T) {
			stored := domain.Issue{IssueSummary: domain.IssueSummary{ID: renderItem, WorkspaceID: renderAcme, ProjectID: renderWeb, Name: "Ship it", ParentID: &renderParent, CreatedByID: &renderOwner, LinkCount: 2}, Intake: &c.intake}
			w := &renderWorld{rows: map[uuid.UUID]app.WebhookRow{renderItem: renderRow(&renderOwner, false)}, grant: renderOwnOnly,
				issue: &stored, attached: 3, now: renderMoment}
			got, err := w.render().Issue(context.Background(), renderOwner, renderItem)
			if err != nil {
				t.Fatal(err)
			}
			want := stored
			want.AttachmentCount, want.Intake = 3, &c.want
			if got.Seen != shared.RenderVisible || got.ProjectID != (uuid.UUID{}) || !reflect.DeepEqual(got.Issue, want) {
				t.Fatalf("Issue = %+v; want visible %+v, intake %+v", got, want, c.want)
			}
		})
	}
}

// A comment is judged by the row of its work item (M8 design 3.6's table): its creator, not the comment's, under the
// guest rule; the comment gone when it or its work item is deleted, with its project and its work item. A visible one
// is answered as a page of its work item's comments shows it, its reactions with it (ListIssueComments).
func TestAWebhookRenderOfACommentDecidesByItsWorkItem(t *testing.T) {
	cases := []struct {
		name    string
		row     *app.WebhookRow
		authErr error
		grant   shared.Grant
		want    shared.RenderSeen
	}{
		{name: "visible", row: ptr(renderRow(&renderOther, false)), grant: renderDecision, want: shared.RenderVisible},
		{name: "own only, on his own work item", row: ptr(renderRow(&renderOwner, false)), grant: renderOwnOnly, want: shared.RenderVisible},
		{name: "own only, on another's", row: ptr(renderRow(&renderOther, false)), grant: renderOwnOnly, want: shared.RenderHidden},
		{name: "project not visible", row: ptr(renderRow(&renderOther, false)), authErr: renderNotVisible, want: shared.RenderHidden},
		{name: "forbidden", row: ptr(renderRow(&renderOther, false)), authErr: renderForbidden, want: shared.RenderHidden},
		{name: "deleted, readable", row: ptr(renderRow(&renderOther, true)), grant: renderDecision, want: shared.RenderGone},
		{name: "deleted, own only, on another's", row: ptr(renderRow(&renderOther, true)), grant: renderOwnOnly, want: shared.RenderHidden},
		{name: "not there", want: shared.RenderHidden},
	}
	reaction := domain.CommentReaction{ID: uuid.NewV7(), CommentID: renderComment, ActorID: renderOther, Reaction: "👍", CreatedAt: renderMoment}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			stored := domain.Comment{ID: renderComment, IssueID: renderItem, ActorID: renderOther, HTML: "<p>hi</p>", Reactions: []domain.CommentReaction{}}
			w := &renderWorld{rows: map[uuid.UUID]app.WebhookRow{}, authErr: c.authErr, grant: c.grant, comment: &stored,
				reactions: []domain.CommentReaction{reaction}, now: renderMoment}
			if c.row != nil {
				w.rows[renderComment] = *c.row
			}
			got, err := w.render().Comment(context.Background(), renderOwner, renderComment)
			if err != nil || got.Seen != c.want {
				t.Fatalf("Comment = %+v, %v; want seen %d", got, err, c.want)
			}
			if c.row != nil && !slices.Contains(w.calls, line("Authorize", shared.Actor{UserID: renderOwner}, domain.ActionRead, renderAcme, renderWeb,
				*c.row.CreatedByID)) {
				t.Errorf("calls = %q; want the decision on the work item's row", w.calls)
			}
			want := app.RenderedComment{Seen: c.want}
			switch c.want {
			case shared.RenderVisible:
				want.Comment = stored
				want.Comment.Reactions = []domain.CommentReaction{reaction}
			case shared.RenderGone:
				want.ProjectID, want.IssueID = renderWeb, renderItem
			}
			if !reflect.DeepEqual(got, want) {
				t.Errorf("Comment = %+v; want %+v", got, want)
			}
			if read := slices.Contains(w.calls, line("GetComment", renderComment)); read != (c.want == shared.RenderVisible) {
				t.Errorf("calls = %q; the comment read in full only when visible", w.calls)
			}
		})
	}
}

// A failing read or decision is the render's error, which the delivery retries, never an answer; and so is a row
// that a full read does not find after the row read it undeleted, which one read-only snapshot never shows (M8 P2c
// spec R6, re-106 m6). With the error goes whether he had been judged to read it by then: only of such a delivery
// is he told that it failed (M8 design 3.7).
func TestAWebhookRenderFailsRatherThanGuess(t *testing.T) {
	for _, c := range []struct {
		name, fail string
		comment    bool
		missing    bool
		unjudged   bool
	}{
		{name: "work item's row", fail: "WebhookIssueRow", unjudged: true},
		{name: "work item's decision", fail: "Authorize", unjudged: true},
		{name: "work item in full", fail: "GetIssue"},
		{name: "work item's attachments", fail: "CountIssueAttachments"},
		{name: "work item gone between the reads", missing: true},
		{name: "comment's row", fail: "WebhookCommentRow", comment: true, unjudged: true},
		{name: "comment's decision", fail: "Authorize", comment: true, unjudged: true},
		{name: "comment in full", fail: "GetComment", comment: true},
		{name: "comment's reactions", fail: "CommentReactions", comment: true},
		{name: "comment gone between the reads", comment: true, missing: true},
	} {
		t.Run(c.name, func(t *testing.T) {
			w := &renderWorld{rows: map[uuid.UUID]app.WebhookRow{renderItem: renderRow(&renderOther, false), renderComment: renderRow(&renderOther, false)},
				grant: renderDecision, fail: c.fail, now: renderMoment}
			if !c.missing {
				w.issue, w.comment = &domain.Issue{IssueSummary: domain.IssueSummary{ID: renderItem}}, &domain.Comment{ID: renderComment}
			}
			var err error
			var seen shared.RenderSeen
			if c.comment {
				var got app.RenderedComment
				got, err = w.render().Comment(context.Background(), renderOwner, renderComment)
				seen = got.Seen
			} else {
				var got app.RenderedIssue
				got, err = w.render().Issue(context.Background(), renderOwner, renderItem)
				seen = got.Seen
			}
			if err == nil || (seen == shared.RenderHidden) != c.unjudged {
				t.Fatalf("render = %d, %v; want an error, hidden %t", seen, err, c.unjudged)
			}
		})
	}
}

func ptr[T any](v T) *T { return &v }
