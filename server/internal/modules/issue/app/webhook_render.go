package app

import (
	"context"
	"errors"
	"fmt"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// WebhookRows reads the row a webhook render decides on (M8 P2c spec 2.9),
// deleted or not, archived or not, without a lock, in the transaction ctx
// carries; found is false for one that is not there, purged too. Its port
// stays beside its one use case, as the module's comment and crawl ports do.
type WebhookRows interface {
	// WebhookIssueRow reads the work item id.
	WebhookIssueRow(ctx context.Context, id uuid.UUID) (r WebhookRow, found bool, err error)
	// WebhookCommentRow reads the comment id with the work item it is on.
	WebhookCommentRow(ctx context.Context, id uuid.UUID) (r WebhookRow, found bool, err error)
}

// WebhookRow is a row as WebhookRows reads it: the work item's workspace,
// project and creator, nil when not known — of the one read, or of the one
// the comment read is on, whose row decides on the comment (M8 design 3.6's
// table) — and that work item; and whether the row is deleted, a comment's
// when it or its work item is.
type WebhookRow struct {
	WorkspaceID, ProjectID, IssueID uuid.UUID
	CreatedByID                     *uuid.UUID
	Deleted                         bool
}

// WebhookRenderDeps are WebhookRender's ports: the rows it decides on, the
// full reads of a work item and of a comment with its reactions, the
// attachments' count, the Authorizer and the business clock.
type WebhookRenderDeps struct {
	Rows   WebhookRows
	Issues interface {
		GetIssue(ctx context.Context, id uuid.UUID) (i domain.Issue, found bool, err error)
	}
	Comments interface {
		CommentReader
		CommentReactionReader
	}
	Attachments AttachmentCounter
	Auth        shared.Authorizer
	Clock       Clock
}

// WebhookRender reads a work item or a comment for a webhook delivery as
// its reader, the webhook's owner, may read it at the attempt (M8 P2c spec
// 2.9, R6; M8 design 3.2, 3.6, 6.3). The reader has no credential there,
// and it needs none: beside the read use cases, not through them, it takes
// no credential lock, no write gate, no lock and no transaction of its own,
// and signs no address. It reads in the transaction ctx carries, which the
// caller gives — the webhook worker's read-only snapshot (ReadTx) — so that
// the row, the decision and the full read see one snapshot. It decides as
// the read API does (Locks.decide): issue.read for shared.Actor{UserID:
// reader} on the work item's project, with its creator, then the guest rule.
type WebhookRender struct{ d WebhookRenderDeps }

// NewWebhookRender returns the render over d.
func NewWebhookRender(d WebhookRenderDeps) *WebhookRender { return &WebhookRender{d: d} }

// RenderedIssue is a work item as WebhookRender answers it: Seen; the work
// item in full, for shared.RenderVisible; its project, for
// shared.RenderGone; nothing else, for shared.RenderHidden, nor with an error
// (shared.Rendering).
type RenderedIssue struct {
	Seen      shared.RenderSeen
	Issue     domain.Issue
	ProjectID uuid.UUID
}

// RenderedComment is a comment as WebhookRender answers it: Seen; the
// comment as a page of its work item's comments shows it, with its
// reactions, for shared.RenderVisible; its project and its work item, for
// shared.RenderGone; nothing else, for shared.RenderHidden, nor with an error
// (shared.Rendering).
type RenderedComment struct {
	Seen               shared.RenderSeen
	Comment            domain.Comment
	ProjectID, IssueID uuid.UUID
}

// Issue renders the work item id for reader (judge): visible, as its
// detail shows it to every reader alike, its attachments counted, its
// intake row as of the clock's moment (domain.IntakeFacts.AsOf), and its
// parent and the work item its intake row duplicates by their stored ids,
// hidden from no reader (M8 design 3.2); it has no count of sub-items and
// no subscription, which are the reader's.
func (u *WebhookRender) Issue(ctx context.Context, reader, id uuid.UUID) (RenderedIssue, error) {
	row, seen, err := u.judge(ctx, reader, u.d.Rows.WebhookIssueRow, id)
	if err != nil || seen != shared.RenderVisible {
		return RenderedIssue{Seen: seen, ProjectID: row.ProjectID}, err
	}
	i, found, err := u.d.Issues.GetIssue(ctx, id)
	switch {
	case err != nil:
		return RenderedIssue{Seen: seen}, err
	case !found:
		return RenderedIssue{Seen: seen}, fmt.Errorf("work item %s read undeleted, then not there: not in one snapshot", id)
	}
	items := []domain.IssueSummary{i.IssueSummary}
	if err := projectAttachments(ctx, u.d.Attachments, items); err != nil {
		return RenderedIssue{Seen: seen}, err
	}
	if i.IssueSummary = items[0]; i.Intake != nil {
		shown := i.Intake.AsOf(u.d.Clock.Now)
		i.Intake = &shown
	}
	return RenderedIssue{Seen: seen, Issue: i}, nil
}

// Comment renders the comment id for reader, by the row of its work item
// (judge): visible, as a page of its work item's comments shows it
// (ListIssueComments).
func (u *WebhookRender) Comment(ctx context.Context, reader, id uuid.UUID) (RenderedComment, error) {
	row, seen, err := u.judge(ctx, reader, u.d.Rows.WebhookCommentRow, id)
	if err != nil || seen != shared.RenderVisible {
		return RenderedComment{Seen: seen, ProjectID: row.ProjectID, IssueID: row.IssueID}, err
	}
	c, found, err := u.d.Comments.GetComment(ctx, id)
	switch {
	case err != nil:
		return RenderedComment{Seen: seen}, err
	case !found:
		return RenderedComment{Seen: seen}, fmt.Errorf("comment %s read undeleted, then not there: not in one snapshot", id)
	}
	out := RenderedComment{Seen: seen}
	err = embedCommentReactions(ctx, u.d.Comments, []domain.Comment{c}, func(cs []domain.Comment) { out.Comment = cs[0] })
	return out, err
}

// judge reads the row of id through read and decides on it for reader, as
// M8 design 3.6's table does: hidden when it is not there, purged too; when
// the Authorizer refuses him issue.read on the work item's project — one he
// does not see, deleted too, or a role the rule does not allow (Forbidden)
// — and when the guest rule hides the work item from him
// (domain.HiddenFrom), deleted or not; else gone when the row is
// deleted, and visible. It answers the row for gone and visible alone.
func (u *WebhookRender) judge(ctx context.Context, reader uuid.UUID, read func(context.Context, uuid.UUID) (WebhookRow, bool, error),
	id uuid.UUID) (WebhookRow, shared.RenderSeen, error) {
	row, found, err := read(ctx, id)
	if err != nil || !found {
		return WebhookRow{}, shared.RenderHidden, err
	}
	target := shared.Target{WorkspaceID: row.WorkspaceID, ProjectID: row.ProjectID}
	if row.CreatedByID != nil {
		target.CreatorID = *row.CreatedByID
	}
	grant, err := u.d.Auth.Authorize(ctx, shared.Actor{UserID: reader}, domain.ActionRead, target)
	switch {
	case errors.Is(err, shared.ErrNotVisible) || errors.Is(err, shared.Forbidden()):
		return WebhookRow{}, shared.RenderHidden, nil
	case err != nil:
		return WebhookRow{}, shared.RenderHidden, err
	case domain.HiddenFrom(row.CreatedByID, reader, grant.OwnOnly):
		return WebhookRow{}, shared.RenderHidden, nil
	case row.Deleted:
		return row, shared.RenderGone, nil
	}
	return row, shared.RenderVisible, nil
}
