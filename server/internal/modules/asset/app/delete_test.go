package app

import (
	"errors"
	"reflect"
	"slices"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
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
			if err := f.delete(t); err != nil || !reflect.DeepEqual(f.rows[want.ID], want) || len(f.events) != tt.events || slices.Contains(f.log, "save pending") || slices.Contains(f.log, "save uploaded") {
				t.Errorf("deleted again: %v by %q, leaving %+v and %d events; want nothing done", err, f.log, f.rows[want.ID], len(f.events))
			}
		})
	}
}

func TestADeletionIsRefused(t *testing.T) {
	for _, tt := range []struct {
		name string
		make func(*files)
		want error
	}{
		{"nobody", func(f *files) { f.actor = shared.Actor{} }, shared.Unauthenticated()},
		{"no such file", func(f *files) { clear(f.rows) }, domain.ErrAssetNotFound},
		{"another's that is bound to nothing", func(f *files) {
			f.edit(accessID(30), func(a *domain.Asset) { a.BoundAt, a.Placement.UserID = nil, accessID(21) })
		}, domain.ErrAssetNotFound},
		{"an image in use", func(f *files) { f.edit(accessID(30), func(a *domain.Asset) { a.Purpose = domain.IssueDescription }) }, domain.ErrAssetBound},
		{"on another work item than its host", func(f *files) { f.edit(accessID(30), func(a *domain.Asset) { a.Placement.IssueID = accessID(41) }) }, domain.ErrAssetScopeChanged},
		{"bound meanwhile", (*files).boundMeanwhile, domain.ErrAssetScopeChanged},
		{"the host may not be written", func(f *files) { f.fail = "check:" + f.source.ID.String() }, nil},
		{"the write fails", func(f *files) { f.fail = "save uploaded" }, nil},
		{"the event fails", func(f *files) { f.fail = "publish" }, nil},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := newFiles()
			f.published(accessID(30), "hello")
			tt.make(f)
			want := tt.want
			if want == nil {
				want = f.failure
			}
			if err := f.delete(t); !errors.Is(err, want) || f.rows[accessID(30)].DeletedAt != nil || len(f.events) != 0 {
				t.Errorf("deleted: %v, leaving %+v and events %+v; want %v and nothing done", err, f.rows[accessID(30)], f.events, want)
			}
		})
	}
}
