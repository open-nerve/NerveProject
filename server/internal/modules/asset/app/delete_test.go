package app

import (
	"errors"
	"reflect"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

func (f *files) delete(t *testing.T) error {
	return NewDelete(DeleteDeps{Events: f, Rows: f, Writer: f, Access: f.access()}).Execute(f.as(t), accessID(30))
}

// A file is deleted by the caller at the business clock's moment, and keeps
// its objects for the cleanup. A work item is told of the attachment it loses
// alone: what it never had is not said to be gone.
func TestAFileIsDeleted(t *testing.T) {
	for _, tt := range []struct {
		name   string
		make   func(*files)
		events int
	}{
		{"an attachment", func(f *files) { f.published(accessID(30), "hello") }, 1},
		{"another's attachment", func(f *files) {
			f.published(accessID(30), "hello")
			f.edit(accessID(30), func(a *domain.Asset) { a.Placement.UserID = accessID(21) })
		}, 1},
		{"an upload that was not confirmed", func(f *files) { f.upload(accessID(30), "hello") }, 0},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := newFiles()
			tt.make(f)
			want := cloneAsset(f.rows[accessID(30)])
			at, by := time.Unix(29, 0), f.actor.UserID
			want.DeletedAt, want.DeletedByID, want.UpdatedAt, want.UpdatedByID = &at, &by, at, &by
			want.StorageRevision++
			if err := f.delete(t); err != nil || !reflect.DeepEqual(f.rows[want.ID], want) {
				t.Fatalf("deleted: %v, leaving %+v; want %+v", err, f.rows[want.ID], want)
			}
			if len(f.events) != tt.events || tt.events == 1 && (f.events[0].Type != domain.EventAttachmentDeleted || f.events[0].Entity.ID != want.ID || *f.events[0].Changes[0].OldID != f.source.ID) {
				t.Errorf("events %+v, want %d, of the attachment deleted", f.events, tt.events)
			}
			f.log = nil
			if err := f.delete(t); err != nil || !reflect.DeepEqual(f.rows[want.ID], want) || len(f.events) != tt.events {
				t.Errorf("deleted again: %v, leaving %+v and %d events; want nothing done", err, f.rows[want.ID], len(f.events))
			}
			sharedtest.WantWrites(t, f.log, "Begin", "CredentialClock.Now", "Clock.Now")
		})
	}
}

// A deletion that is refused has written nothing by then, and one that fails
// is rolled back.
func TestADeletionIsRefused(t *testing.T) {
	deleting := []string{"Begin", "CredentialClock.Now", "Clock.Now", "SaveAsset uploaded", "Publish"}
	for _, tt := range []struct {
		name string
		make func(*files)
		want error
		at   string // the last of deleting that it came to; none of them is ""
	}{
		{"nobody", func(f *files) { f.actor = shared.Actor{} }, shared.Unauthenticated(), ""},
		{"no such file", func(f *files) { clear(f.rows) }, domain.ErrAssetNotFound, ""},
		{"another's that is bound to nothing", func(f *files) {
			f.edit(accessID(30), func(a *domain.Asset) { a.BoundAt, a.Placement.UserID = nil, accessID(21) })
		}, domain.ErrAssetNotFound, ""},
		{"an image in use", func(f *files) { f.edit(accessID(30), func(a *domain.Asset) { a.Purpose = domain.IssueDescription }) }, domain.ErrAssetBound, "Clock.Now"},
		{"on another work item than its host", func(f *files) { f.edit(accessID(30), func(a *domain.Asset) { a.Placement.IssueID = accessID(41) }) }, domain.ErrAssetScopeChanged, "CredentialClock.Now"},
		{"bound meanwhile", (*files).boundMeanwhile, domain.ErrAssetScopeChanged, "Clock.Now"},
		{"the host may not be written", func(f *files) { f.fail = "Check " + f.source.ID.String() }, nil, "CredentialClock.Now"},
		{"the write fails", func(f *files) { f.fail = "SaveAsset uploaded" }, nil, "SaveAsset uploaded"},
		{"the event fails", func(f *files) { f.fail = "Publish" }, nil, "Publish"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := newFiles()
			f.published(accessID(30), "hello")
			tt.make(f)
			want := tt.want
			if want == nil {
				want = f.failure
			}
			err := f.delete(t)
			if !errors.Is(err, want) {
				t.Errorf("deleted: %v; want %v", err, want)
			}
			f.wantRolledBack(t, err, throughOr(deleting, tt.at)...)
		})
	}
}
