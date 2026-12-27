package app_test

import (
	"errors"
	"reflect"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/content"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func wantCollaborationEvent(t *testing.T, p *recordedEvents, eventType, kind string, id uuid.UUID, changes []shared.Change) {
	t.Helper()
	if len(p.rows) != 1 {
		t.Fatalf("published %d events, want one %s", len(p.rows), eventType)
	}
	e := p.rows[0]
	if e.ID == (uuid.UUID{}) || e.ID == id || e.Type != eventType || e.Entity != (shared.EntityRef{Kind: kind, ID: id}) || e.WorkspaceID != acme || e.ProjectID != web || e.ActorID == nil || *e.ActorID != alice || !e.OccurredAt.Equal(clockNow) {
		t.Errorf("event envelope=%+v", e)
	}
	if !reflect.DeepEqual(e.Changes, changes) {
		t.Errorf("changes=%+v want=%+v", e.Changes, changes)
	}
}

func TestCommentEvents(t *testing.T) {
	for _, operation := range []string{"create", "update", "delete", "same HTML"} {
		for _, fail := range []bool{false, true} {
			t.Run(line(operation, fail), func(t *testing.T) {
				_, _, w, f := newCommentWrites()
				p := &recordedEvents{t: t}
				if fail {
					p.fail = errDisk
				}
				p.before = func(shared.Event) {
					if operation == "create" && f.inserted == nil || operation == "update" && f.updated == nil || operation == "delete" && f.deleted == nil {
						t.Fatalf("published before business write: operation = %q; f.inserted = %+v; f.updated = %+v; f.deleted = %+v", operation, f.inserted, f.updated, f.deleted)
					}
					if operation == "delete" && w.log.calls[len(w.log.calls)-1] != line("DeleteCommentReactionRows", f.current.ID) {
						t.Fatalf("published before child reaction deletion: w.log.calls = %q", w.log.calls)
					}
				}
				clock := clockAt{at: clockNow, log: w.log}
				id, issue := f.current.ID, f.current.IssueID
				html := "<p>After</p><script>bad()</script>"
				var err error
				changes := []shared.Change{{Field: "comment_html", New: evptr("<p>After</p>")}, {Field: "issue", NewID: &issue}}
				switch operation {
				case "create":
					c := app.NewCreateIssueComment(app.CreateIssueCommentDeps{Events: p, Locks: w.locks, Comments: f, Members: w.project, Sanitizer: content.NewSanitizer(), Clock: clock})
					var got domain.Comment
					got, err = c.Execute(as(alice), f.current.IssueID, domain.NewComment{HTML: html})
					id = got.ID
					if fail && f.inserted != nil {
						id = f.inserted.Comment.ID
					}
				case "update", "same HTML":
					// The event must use the lock-time HTML, not the earlier precheck value.
					w.project.waited = func() { f.current.HTML = "<p>Locked</p>" }
					if operation == "same HTML" {
						html = "<p>Locked</p><script>bad()</script>"
					}
					u := app.NewUpdateIssueComment(app.UpdateIssueCommentDeps{Events: p, Locks: w.locks, Comments: f, Members: w.project, Sanitizer: content.NewSanitizer(), Clock: clock})
					_, err = u.Execute(as(alice), id, html)
					changes[0].Old = evptr("<p>Locked</p>")
				case "delete":
					f.current.ActorID = bob
					w.auth.grants = []shared.Grant{{ProjectAdmin: true}, {ProjectAdmin: true}}
					w.project.waited = func() { f.current.HTML = "<p>Locked</p>" }
					d := app.NewDeleteIssueComment(app.DeleteIssueCommentDeps{Events: p, Locks: w.locks, Comments: f, Clock: clock})
					err = d.Execute(as(alice), id)
					changes = []shared.Change{{Field: "comment_html", Old: evptr("<p>Locked</p>")}, {Field: "issue", OldID: &issue}}
				}
				if operation == "same HTML" {
					if err != nil || len(p.rows) != 0 || eventClockReads(w) != 0 {
						t.Fatal("no-op published/read clock", err, p.rows)
					}
					return
				}
				if fail {
					if !errors.Is(err, errDisk) {
						t.Fatalf("publisher error lost: %v", err)
					}
				} else if err != nil {
					t.Fatal(err)
				}
				wantCollaborationEvent(t, p, "issue.comment_"+map[string]string{"create": "created", "update": "updated", "delete": "deleted"}[operation], "issue_comment", id, changes)
				if eventClockReads(w) != 1 {
					t.Fatal("event did not reuse business clock")
				}
			})
		}
	}
}

func TestReactionEvents(t *testing.T) {
	for _, comment := range []bool{false, true} {
		for _, remove := range []bool{false, true} {
			for _, fail := range []bool{false, true} {
				t.Run(line("comment", comment, "remove", remove, "fail", fail), func(t *testing.T) {
					p := &recordedEvents{t: t}
					if fail {
						p.fail = errDisk
					}
					var w *world
					var id, container uuid.UUID
					var err error
					field, kind := "issue", "issue_reaction"
					if comment {
						_, _, world, f := newCommentReaction()
						w = world
						container = f.current.ID
						id = uuid.NewV7()
						field, kind = "comment", "comment_reaction"
						key := app.ReactionKey{ResourceID: container, ActorID: alice, Reaction: "10084-65039"}
						d := app.AddCommentReactionDeps{Events: p, Locks: w.locks, Comments: f, Reactions: f, Clock: clockAt{at: clockNow, log: w.log}}
						p.before = func(shared.Event) {
							if remove && f.removed == nil || !remove && f.added == nil {
								t.Fatalf("event preceded reaction write: remove = %t; f.removed = %+v; f.added = %+v", remove, f.removed, f.added)
							}
						}
						if remove {
							f.rows[key] = domain.CommentReaction{ID: id, WorkspaceID: acme, ProjectID: web, CommentID: container, ActorID: alice, Reaction: "10084-65039"}
							err = app.NewRemoveCommentReaction(d).Execute(as(alice), container, key.Reaction)
						} else {
							_, err = app.NewAddCommentReaction(d).Execute(as(alice), container, key.Reaction)
							if f.added != nil {
								id = f.added.Reaction.ID
							}
						}
						if f.marked != nil || f.updated != nil || w.issues.activities != nil {
							t.Fatalf("comment reaction touched parent audit: f.marked = %+v; f.updated = %+v; w.issues.activities = %+v", f.marked, f.updated, w.issues.activities)
						}
					} else {
						_, _, world, f, target := newReaction()
						w = world
						container = target
						id = uuid.NewV7()
						key := app.ReactionKey{ResourceID: container, ActorID: alice, Reaction: "10084-65039"}
						d := app.AddIssueReactionDeps{Events: p, Locks: w.locks, Reactions: f, Clock: clockAt{at: clockNow, log: w.log}}
						p.before = func(shared.Event) {
							if remove && f.removed == nil || !remove && f.added == nil {
								t.Fatalf("event preceded reaction write: remove = %t; f.removed = %+v; f.added = %+v", remove, f.removed, f.added)
							}
						}
						if remove {
							f.rows[key] = domain.IssueReaction{ID: id, WorkspaceID: acme, ProjectID: web, IssueID: container, ActorID: alice, Reaction: key.Reaction}
							err = app.NewRemoveIssueReaction(d).Execute(as(alice), container, key.Reaction)
						} else {
							_, err = app.NewAddIssueReaction(d).Execute(as(alice), container, key.Reaction)
							if f.added != nil {
								id = f.added.Reaction.ID
							}
						}
					}
					if id == container || id == alice || container == alice {
						t.Fatalf("fixture must distinguish row/container/actor: id = %+v; container = %+v; alice = %+v", id, container, alice)
					}
					if fail {
						if !errors.Is(err, errDisk) {
							t.Fatalf("publisher error lost: %v", err)
						}
					} else if err != nil {
						t.Fatal(err)
					}
					eventType := "issue.reaction_added"
					changes := []shared.Change{{Field: "reaction", New: evptr("10084-65039")}, {Field: field, NewID: &container}}
					if remove {
						eventType = "issue.reaction_removed"
						changes = []shared.Change{{Field: "reaction", Old: evptr("10084-65039")}, {Field: field, OldID: &container}}
					}
					wantCollaborationEvent(t, p, eventType, kind, id, changes)
					if eventClockReads(w) != 1 {
						t.Fatal("event did not reuse business clock")
					}
				})
			}
		}
	}
}

// A comment's write that is refused, or whose rows cannot be written, answers
// why and publishes nothing.
func TestCommentEventsRefused(t *testing.T) {
	const create, update, remove = "create", "update", "delete"
	hidden := func(w *world, _ *writableComments) { w.auth.answers = []error{shared.ErrNotVisible} }
	projectArchived := func(w *world, _ *writableComments) { w.project.locked.Archived = true }
	issueArchived := func(w *world, _ *writableComments) { w.issues.archivedAt = &earlier }
	another := func(_ *world, f *writableComments) { f.current.ActorID = bob }
	failing := func(port string) func(*world, *writableComments) {
		return func(w *world, _ *writableComments) { w.log.fail = port }
	}
	for _, tt := range []struct {
		operation, name string
		make            func(*world, *writableComments)
		want            error
	}{
		{create, "hidden", hidden, domain.ErrIssueNotFound},
		{create, "project archived", projectArchived, domain.ErrProjectArchived},
		{create, "issue archived", issueArchived, domain.ErrIssueArchived},
		{create, "the row is not written", failing("InsertComment"), errDisk},
		{update, "hidden", hidden, domain.ErrCommentNotFound},
		{update, "project archived", projectArchived, domain.ErrProjectArchived},
		{update, "issue archived", issueArchived, domain.ErrIssueArchived},
		{update, "not the author", another, domain.ErrNotAuthor},
		{update, "the row is not written", failing("UpdateComment"), errDisk},
		{update, "its reactions are not read", failing("CommentReactions"), errDisk},
		{remove, "hidden", hidden, domain.ErrCommentNotFound},
		{remove, "project archived", projectArchived, domain.ErrProjectArchived},
		{remove, "issue archived", issueArchived, domain.ErrIssueArchived},
		{remove, "not the author", another, domain.ErrNotAuthor},
		{remove, "its reactions are not deleted", failing("DeleteCommentReactionRows"), errDisk},
	} {
		t.Run(line(tt.operation, tt.name), func(t *testing.T) {
			_, _, w, f := newCommentWrites()
			p := &recordedEvents{t: t}
			tt.make(w, f)
			clock := clockAt{at: clockNow, log: w.log}
			var err error
			switch tt.operation {
			case create:
				_, err = app.NewCreateIssueComment(app.CreateIssueCommentDeps{Events: p, Locks: w.locks, Comments: f, Members: w.project, Sanitizer: content.NewSanitizer(), Clock: clock}).Execute(as(alice), f.current.IssueID, domain.NewComment{HTML: "<p>After</p>"})
			case update:
				_, err = app.NewUpdateIssueComment(app.UpdateIssueCommentDeps{Events: p, Locks: w.locks, Comments: f, Members: w.project, Sanitizer: content.NewSanitizer(), Clock: clock}).Execute(as(alice), f.current.ID, "<p>After</p>")
			case remove:
				err = app.NewDeleteIssueComment(app.DeleteIssueCommentDeps{Events: p, Locks: w.locks, Comments: f, Clock: clock}).Execute(as(alice), f.current.ID)
			}
			if !errors.Is(err, tt.want) || len(p.rows) != 0 {
				t.Errorf("%s: %v with events %+v; want %v and none", tt.operation, err, p.rows, tt.want)
			}
		})
	}
}

// A reaction that is refused, or whose row cannot be written, answers why and
// publishes nothing: on a work item and on a comment, added and taken back.
func TestReactionEventsRefused(t *testing.T) {
	type refusal struct {
		name string
		make func(*world)
		want error
	}
	common := []refusal{
		{"project archived", func(w *world) { w.project.locked.Archived = true }, domain.ErrProjectArchived},
		{"issue archived", func(w *world) { w.issues.archivedAt = &earlier }, domain.ErrIssueArchived},
	}
	hidden := func(w *world) { w.auth.answers = []error{shared.ErrNotVisible} }
	failing := func(port string) refusal {
		return refusal{"the row is not written", func(w *world) { w.log.fail = port }, errDisk}
	}
	none := func(*world) {}
	for _, tt := range []struct {
		name    string
		comment bool
		remove  bool
		there   bool // whether the caller has the reaction already
		cases   []refusal
	}{
		{"added to a work item", false, false, false, append(common, refusal{"hidden", hidden, domain.ErrIssueNotFound}, failing("InsertIssueReaction"))},
		{"added twice to a work item", false, false, true, []refusal{{"there already", none, domain.ErrReactionExists}}},
		{"taken back from a work item", false, true, true, append(common, refusal{"hidden", hidden, domain.ErrIssueNotFound}, failing("DeleteIssueReaction"))},
		{"taken back twice from a work item", false, true, false, []refusal{{"not there", none, domain.ErrReactionNotFound}}},
		{"added to a comment", true, false, false, append(common, refusal{"hidden", hidden, domain.ErrCommentNotFound}, failing("InsertCommentReaction"))},
		{"added twice to a comment", true, false, true, []refusal{{"there already", none, domain.ErrReactionExists}}},
		{"taken back from a comment", true, true, true, append(common, refusal{"hidden", hidden, domain.ErrCommentNotFound}, failing("DeleteCommentReaction"))},
		{"taken back twice from a comment", true, true, false, []refusal{{"not there", none, domain.ErrReactionNotFound}}},
	} {
		for _, refused := range tt.cases {
			t.Run(line(tt.name, refused.name), func(t *testing.T) {
				p := &recordedEvents{t: t}
				var err error
				if tt.comment {
					_, _, w, f := newCommentReaction()
					refused.make(w)
					key := app.ReactionKey{ResourceID: f.current.ID, ActorID: alice, Reaction: "128077-65039"}
					if tt.there {
						f.rows[key] = domain.CommentReaction{ID: uuid.NewV7(), CommentID: f.current.ID, Reaction: key.Reaction}
					}
					d := app.AddCommentReactionDeps{Events: p, Locks: w.locks, Comments: f, Reactions: f, Clock: clockAt{at: clockNow, log: w.log}}
					if tt.remove {
						err = app.NewRemoveCommentReaction(d).Execute(as(alice), key.ResourceID, key.Reaction)
					} else {
						_, err = app.NewAddCommentReaction(d).Execute(as(alice), key.ResourceID, key.Reaction)
					}
				} else {
					_, _, w, f, id := newReaction()
					refused.make(w)
					key := app.ReactionKey{ResourceID: id, ActorID: alice, Reaction: "128077-65039"}
					if tt.there {
						f.rows[key] = domain.IssueReaction{ID: uuid.NewV7(), IssueID: id, Reaction: key.Reaction}
					}
					d := app.AddIssueReactionDeps{Events: p, Locks: w.locks, Reactions: f, Clock: clockAt{at: clockNow, log: w.log}}
					if tt.remove {
						err = app.NewRemoveIssueReaction(d).Execute(as(alice), id, key.Reaction)
					} else {
						_, err = app.NewAddIssueReaction(d).Execute(as(alice), id, key.Reaction)
					}
				}
				if !errors.Is(err, refused.want) || len(p.rows) != 0 {
					t.Errorf("%v with events %+v; want %v and none", err, p.rows, refused.want)
				}
			})
		}
	}
}
