package app_test

import (
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// Each write on a work item's comments, reactions and links is decided on as
// its own action, before the lock and under it, reads what it changes, or
// must not find, under the lock too, then the clock once, and makes each of
// its writes once, in this order.
func TestEachCollaborationWriteMakesItsWritesOnce(t *testing.T) {
	const reaction = "10084-65039"
	for _, tt := range []struct {
		name   string
		action shared.Action
		run    func(t *testing.T) (*world, []string, error) // the write, and its steps once decided under the lock
	}{
		{"a comment changed", domain.ActionWriteComment, func(*testing.T) (*world, []string, error) {
			u, d, w, f := newCommentWrites()
			return w, []string{line("GetComment", f.current.ID), "Now", line("MarkChanged", []uuid.UUID{f.current.IssueID}), line("InsertSubscribers", []uuid.UUID{alice}),
					line("UpdateComment", f.current.ID)},
				executeCommentWrite(true, u, d, f.current.ID)
		}},
		{"a comment deleted", domain.ActionWriteComment, func(*testing.T) (*world, []string, error) {
			u, d, w, f := newCommentWrites()
			return w, []string{line("GetComment", f.current.ID), "Now", line("MarkChanged", []uuid.UUID{f.current.IssueID}), line("DeleteComment", f.current.ID),
					line("DeleteCommentReactionRows", f.current.ID)},
				executeCommentWrite(false, u, d, f.current.ID)
		}},
		{"a reaction added to a comment", domain.ActionWriteReaction, func(*testing.T) (*world, []string, error) {
			add, _, w, f := newCommentReaction()
			_, err := add.Execute(as(alice), f.current.ID, reaction)
			return w, []string{line("GetComment", f.current.ID), "CommentReaction", "Now", "InsertCommentReaction"}, err
		}},
		{"a reaction taken off a comment", domain.ActionWriteReaction, func(*testing.T) (*world, []string, error) {
			_, remove, w, f := newCommentReaction()
			f.rows[app.ReactionKey{ResourceID: f.current.ID, ActorID: alice, Reaction: reaction}] = domain.CommentReaction{ID: uuid.NewV7(), WorkspaceID: acme,
				ProjectID: web, CommentID: f.current.ID, ActorID: alice, Reaction: reaction}
			return w, []string{line("GetComment", f.current.ID), "CommentReaction", "Now", "DeleteCommentReaction"}, remove.Execute(as(alice), f.current.ID, reaction)
		}},
		{"a reaction added to a work item", domain.ActionWriteReaction, func(*testing.T) (*world, []string, error) {
			add, _, w, _, id := newReaction()
			_, err := add.Execute(as(alice), id, reaction)
			return w, []string{"IssueReaction", "Now", line("MarkChanged", []uuid.UUID{id}), "InsertIssueReaction"}, err
		}},
		{"a reaction taken off a work item", domain.ActionWriteReaction, func(*testing.T) (*world, []string, error) {
			_, remove, w, f, id := newReaction()
			f.rows[app.ReactionKey{ResourceID: id, ActorID: alice, Reaction: reaction}] = domain.IssueReaction{ID: uuid.NewV7(), WorkspaceID: acme, ProjectID: web,
				IssueID: id, ActorID: alice, Reaction: reaction}
			return w, []string{"IssueReaction", "Now", line("MarkChanged", []uuid.UUID{id}), "DeleteIssueReaction"}, remove.Execute(as(alice), id, reaction)
		}},
		{"a link changed", domain.ActionUpdate, func(t *testing.T) (*world, []string, error) {
			update, _, w, f, _ := newLinkWrites(t)
			_, err := update.Execute(as(alice), f.current.ID, domain.LinkPatch{URL: evptr("169.254.169.254/after")})
			return w, []string{line("GetLink", f.current.ID), "LinkURLExists", "Now", line("MarkChanged", []uuid.UUID{f.current.IssueID}), "UpdateLink",
				line("InsertActivities", 1)}, err
		}},
		{"a link deleted", domain.ActionUpdate, func(t *testing.T) (*world, []string, error) {
			_, remove, w, f, _ := newLinkWrites(t)
			return w, []string{line("GetLink", f.current.ID), "Now", line("MarkChanged", []uuid.UUID{f.current.IssueID}), "DeleteLink", line("InsertActivities", 1)}, remove.Execute(as(alice), f.current.ID)
		}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w, steps, err := tt.run(t)
			if err != nil {
				t.Fatal(err)
			}
			decided := line("Authorize", alice, tt.action, acme, web)
			sharedtest.WantWrites(t, w.log.calls, slices.Concat([]string{decided + " outside tx", "Begin", line("Lock", web), decided}, steps)...)
		})
	}
}
