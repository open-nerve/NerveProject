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

func (f *files) get(t *testing.T) (domain.Asset, error) {
	return NewGet(GetDeps{Rows: f, Hosts: f, ReadTx: f}).Execute(f.as(t), accessID(30))
}

// A file is read with its host in one transaction, without the gate or a
// lock: by the one who uploaded it at any time, by the host's readers once it
// is bound to it.
func TestAFileIsRead(t *testing.T) {
	for _, tt := range []struct {
		name string
		make func(*files)
	}{
		{"its uploader's, before it is confirmed", func(f *files) { f.upload(accessID(30), "hello") }},
		{"another's, bound", func(f *files) {
			f.published(accessID(30), "hello")
			f.edit(accessID(30), func(a *domain.Asset) { a.Placement.UserID = accessID(21) })
		}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := newFiles()
			tt.make(f)
			got, err := f.get(t)
			if err != nil || !reflect.DeepEqual(got, f.rows[accessID(30)]) {
				t.Errorf("read %+v, %v; want %+v", got, err, f.rows[accessID(30)])
			}
			if want := []string{"Begin", "FindAsset", "Inspect " + f.source.ID.String(), "End"}; !slices.Equal(f.log, want) {
				t.Errorf("read by %q, want %q", f.log, want)
			}
		})
	}
}

func TestAReadIsRefused(t *testing.T) {
	for _, tt := range []struct {
		name string
		make func(*files)
		want error
	}{
		{"nobody", func(f *files) { f.actor = shared.Actor{} }, shared.Unauthenticated()},
		{"no such file", func(f *files) { clear(f.rows) }, domain.ErrAssetNotFound},
		{"deleted", func(f *files) {
			f.edit(accessID(30), func(a *domain.Asset) { a.MarkDeleted(domain.DeletionStamp{At: time.Unix(20, 0)}) })
		}, domain.ErrAssetNotFound},
		{"another's that is bound to nothing", func(f *files) {
			f.edit(accessID(30), func(a *domain.Asset) { a.BoundAt, a.Placement.UserID = nil, accessID(21) })
		}, domain.ErrAssetNotFound},
		{"on another work item than its host", func(f *files) { f.edit(accessID(30), func(a *domain.Asset) { a.Placement.IssueID = accessID(41) }) }, domain.ErrAssetScopeChanged},
		{"the host may not be read", func(f *files) { f.fail = "Inspect " + f.source.ID.String() }, nil},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := newFiles()
			f.published(accessID(30), "hello")
			tt.make(f)
			want := tt.want
			if want == nil {
				want = f.failure
			}
			if got, err := f.get(t); !errors.Is(err, want) || !reflect.DeepEqual(got, domain.Asset{}) {
				t.Errorf("read %+v, %v; want %v", got, err, want)
			}
		})
	}
}
