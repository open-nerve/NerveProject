package app_test

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/content"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// commentBindingProbe is the module that owns a comment's assets: lock and
// bind answer it, in a transaction. Outside of one it refuses either, as the
// store does.
type commentBindingProbe struct {
	lock func(app.ContentBindRequest) (time.Time, error)
	bind func(app.ContentBindRequest, time.Time) error
}

func (p commentBindingProbe) LockContent(ctx context.Context, q app.ContentBindRequest) (time.Time, error) {
	if !sharedtest.InTx(ctx) {
		return time.Time{}, errors.New("LockContent outside a transaction")
	}
	return p.lock(q)
}
func (p commentBindingProbe) BindContent(ctx context.Context, q app.ContentBindRequest, at time.Time) error {
	if !sharedtest.InTx(ctx) {
		return errors.New("BindContent outside a transaction")
	}
	return p.bind(q, at)
}

// This boundary test catches moving the first asset lock after a comment write
// or replacing the lock-returned moment with a second clock read. Real SQL
// atomicity and eligibility are covered through bootstrap's actual HTTP routes.
func TestCommentAssetsLockBeforeWrite(t *testing.T) {
	for _, edit := range []bool{false, true} {
		for _, fail := range []string{"", "lock", "bind"} {
			t.Run(fmt.Sprintf("edit=%t/%s", edit, fail), func(t *testing.T) {
				_, _, w, f := newCommentWrites()
				at := clockNow.Add(time.Hour)
				var locked app.ContentBindRequest
				locks, binds := 0, 0
				p := &recordedEvents{t: t}
				probe := commentBindingProbe{
					lock: func(q app.ContentBindRequest) (time.Time, error) {
						locks++
						locked = q
						if f.inserted != nil || f.updated != nil || f.marked != nil || f.subscribed != nil || slices.Contains(w.log.calls, "Now") {
							t.Errorf("comment wrote or read clock before complete asset lock: f.inserted = %+v; f.updated = %+v; f.marked = %+v; f.subscribed = %+v; w.log.calls = %q", f.inserted, f.updated, f.marked, f.subscribed, w.log.calls)
						}
						if q.ActorID != alice || q.Host.WorkspaceID != acme || q.Host.ProjectID != web || q.Host.IssueID != f.current.IssueID || q.Host.CommentID == uuid.Nil() || q.NewComment == edit || !slices.Equal(q.ImageIDs, []uuid.UUID{bob, carol}) {
							t.Error("wrong locked content scope", q)
						}
						if edit && (q.Host.CommentID != f.current.ID || len(q.AttachmentIDs) != 0) || !edit && !slices.Equal(q.AttachmentIDs, []uuid.UUID{dave}) {
							t.Error("wrong comment preparation set", q)
						}
						if fail == "lock" {
							return time.Time{}, errDisk
						}
						return at, nil
					},
					bind: func(q app.ContentBindRequest, got time.Time) error {
						binds++
						if locks != 1 || !reflect.DeepEqual(q, locked) || !got.Equal(at) {
							t.Errorf("binding did not reuse locked set and time: locks = %d, want 1; q = %+v, want %+v; got = %+v, want %+v", locks, q, locked, got, at)
						}
						written := f.inserted
						if edit {
							written = f.updated
						}
						if written == nil || written.Comment.ID != q.Host.CommentID || !written.At.Equal(at) || len(p.rows) != 0 {
							t.Errorf("binding must follow INSERT/UPDATE and precede event: written = %+v; len(p.rows) = %d, want 0", written, len(p.rows))
						}
						if fail == "bind" {
							return errDisk
						}
						return nil
					},
				}
				p.before = func(e shared.Event) {
					if binds != 1 || !e.OccurredAt.Equal(at) || e.Entity.ID != locked.Host.CommentID {
						t.Errorf("event preceded content or had another stamp: binds = %d, want 1; e.OccurredAt = %+v, want %+v; e.Entity.ID = %+v, want %+v", binds, e.OccurredAt, at, e.Entity.ID, locked.Host.CommentID)
					}
				}
				html := fmt.Sprintf(`<p>Images</p><image-component src="%s"></image-component><image-component src="%s"></image-component>`, bob, carol)
				var got domain.Comment
				var err error
				if edit {
					u := app.NewUpdateIssueComment(app.UpdateIssueCommentDeps{ContentBindings: probe, Events: p, Locks: w.locks, Comments: f, Members: w.project, Sanitizer: content.NewSanitizer(), Clock: sharedtest.Clock{At: earlier, Log: &w.log.calls}})
					got, err = u.Execute(as(alice), f.current.ID, html)
				} else {
					u := app.NewCreateIssueComment(app.CreateIssueCommentDeps{ContentBindings: probe, Events: p, Locks: w.locks, Comments: f, Members: w.project, Sanitizer: content.NewSanitizer(), Clock: sharedtest.Clock{At: earlier, Log: &w.log.calls}})
					got, err = u.Execute(as(alice), f.current.IssueID, domain.NewComment{HTML: html, AttachmentIDs: []uuid.UUID{dave}})
				}
				if fail != "" {
					if err != errDisk || len(p.rows) != 0 {
						t.Fatal("binding failure was swallowed", err, p.rows)
					}
					return
				}
				if err != nil || locks != 1 || binds != 1 || !got.UpdatedAt.Equal(at) || slices.Contains(w.log.calls, "Now") || len(p.rows) != 1 {
					t.Fatal("content write did not use one locked moment", got, err, locks, binds, w.log.calls)
				}
			})
		}
	}
}
