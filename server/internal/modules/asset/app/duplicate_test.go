package app

import (
	"errors"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

func (f *files) duplicate(t *testing.T, in domain.DuplicateAsset) (domain.Asset, error) {
	return NewDuplicate(DuplicateDeps{Publication: f.publication(), Rows: f, Creator: f, Writer: f, Access: f.access(), Storage: f.sealing(),
		SizeLimit: 100, OperationTimeout: time.Minute, RuntimeNow: f.runtimeNow}).Execute(f.as(t), accessID(30), in)
}

// onTarget is a copy to the other work item, under the file's own name.
func (f *files) onTarget() domain.DuplicateAsset {
	return domain.DuplicateAsset{Purpose: domain.IssueAttachment, Scope: f.target}
}

// copied is the row that a copy made, besides the file itself.
func (f *files) copied(t *testing.T) domain.Asset {
	t.Helper()
	for id, a := range f.rows {
		if id != accessID(30) {
			return a
		}
	}
	t.Fatal("no copy was made")
	return domain.Asset{}
}

// A copy is a file of its own, of the caller's, on the host he names, with
// the content copied to an object of its own; the file itself is as it was.
func TestAFileIsCopied(t *testing.T) {
	renamed := "copy.txt"
	for _, tt := range []struct {
		name string
		as   *string
		want string
	}{{"under its own name", nil, "report.txt"}, {"under another", &renamed, renamed}} {
		t.Run(tt.name, func(t *testing.T) {
			f := newFiles()
			source := f.published(accessID(30), "hello")
			f.edit(source.ID, func(a *domain.Asset) { a.Placement.UserID = accessID(21) }) // a reader copies it
			source = f.rows[source.ID]
			in := f.onTarget()
			in.Name = tt.as
			got, err := f.duplicate(t, in)
			if err != nil {
				t.Fatal(err)
			}
			at, by := time.Unix(29, 0), f.actor.UserID
			final := got.Metadata.Final
			if !got.Published() || final.Key.AssetID() != got.ID || final.Key == source.Metadata.Final.Key || final.SHA256 != source.Metadata.Final.SHA256 || f.storage.held[final.Key].content != "hello" {
				t.Fatalf("copied %+v with the content %+v, want an object of its own of the same bytes", got, final)
			}
			want := domain.Asset{ID: got.ID, Purpose: domain.IssueAttachment, Name: tt.want, ContentType: "text/plain", Size: 5, Uploaded: true,
				Placement: f.hosts[f.target.ID].placement(by), CreatedAt: at, UpdatedAt: at, BoundAt: &at, CreatedByID: &by, UpdatedByID: &by, StorageRevision: got.StorageRevision,
				Metadata: domain.StorageMetadata{SchemaVersion: 1, Origin: domain.OriginCopy, Final: final, Candidates: []domain.Candidate{}}}
			if !reflect.DeepEqual(got, want) || !reflect.DeepEqual(f.rows[got.ID], got) {
				t.Errorf("copied %+v, stored %+v, want %+v", got, f.rows[got.ID], want)
			}
			if !reflect.DeepEqual(f.rows[source.ID], source) {
				t.Errorf("the file is %+v after it, want %+v", f.rows[source.ID], source)
			}
			if len(f.events) != 1 || f.events[0].Type != domain.EventAttachmentAdded || f.events[0].Entity.ID != got.ID || *f.events[0].Changes[0].NewID != f.target.ID {
				t.Errorf("events %+v, want the copy added to the other work item", f.events)
			}
		})
	}
}

// A copy refused before the storage is asked makes no row.
func TestACopyIsRefused(t *testing.T) {
	image := func(in *domain.DuplicateAsset) { in.Purpose = domain.IssueDescription }
	for _, tt := range []struct {
		name string
		make func(*files, *domain.DuplicateAsset)
		want error
	}{
		{"nobody", func(f *files, _ *domain.DuplicateAsset) { f.actor = shared.Actor{} }, shared.Unauthenticated()},
		{"no such file", func(f *files, _ *domain.DuplicateAsset) { clear(f.rows) }, domain.ErrAssetNotFound},
		{"another's that is bound to nothing", func(f *files, _ *domain.DuplicateAsset) {
			f.edit(accessID(30), func(a *domain.Asset) { a.BoundAt, a.Placement.UserID = nil, accessID(21) })
		}, domain.ErrAssetNotFound},
		{"not uploaded", func(f *files, _ *domain.DuplicateAsset) { f.upload(accessID(30), "hello") }, domain.ErrAssetNotUploaded},
		{"no image, for an image's use", func(_ *files, in *domain.DuplicateAsset) { image(in) }, domain.ErrAssetTypeUnsupported},
		{"over the limit since", func(f *files, _ *domain.DuplicateAsset) {
			f.edit(accessID(30), func(a *domain.Asset) { a.Size = 101 })
		}, domain.ErrAssetTooLarge},
		{"on another work item than its host", func(f *files, _ *domain.DuplicateAsset) {
			f.edit(accessID(30), func(a *domain.Asset) { a.Placement.IssueID = accessID(41) })
		}, domain.ErrAssetScopeChanged},
		{"bound meanwhile", func(f *files, _ *domain.DuplicateAsset) { f.boundMeanwhile() }, domain.ErrAssetScopeChanged},
		{"the target may not be written", func(f *files, _ *domain.DuplicateAsset) { f.fail = "Check " + f.target.ID.String() }, nil},
		{"the row is not made", func(f *files, _ *domain.DuplicateAsset) { f.fail = "CreateAsset" }, nil},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := newFiles()
			f.published(accessID(30), "hello")
			in := f.onTarget()
			tt.make(f, &in)
			want := tt.want
			if want == nil {
				want = f.failure
			}
			rows := len(f.rows)
			if got, err := f.duplicate(t, in); !errors.Is(err, want) || !reflect.DeepEqual(got, domain.Asset{}) {
				t.Errorf("copied %+v, %v; want %v", got, err, want)
			}
			if len(f.rows) != rows {
				t.Errorf("left %+v; want no copy", f.rows)
			}
			sharedtest.WantNone(t, f.log, "Storage.Inspect")
		})
	}
	f := newFiles()
	bad, in := "a/b", f.onTarget()
	in.Name = &bad
	var invalid *shared.Error
	if _, err := f.duplicate(t, in); !errors.As(err, &invalid) || invalid.Kind != shared.KindInvalid || len(invalid.Fields) != 1 || invalid.Fields[0].Field != "name" || len(f.log) != 0 {
		t.Errorf("a name with a slash: %+v by %q; want the name refused at once", err, f.log)
	}
}

// What goes wrong once the copy's row is made is the answer, leaves it
// without content and its attempt recorded, for the cleanup. A write that
// fails takes those before it back with its transaction.
func TestACopyThatFailsLeavesItsAttempt(t *testing.T) {
	made := []string{"Begin", "CredentialClock.Now", "Clock.Now", "CreateAsset", "End"}
	sealed := append(slices.Clone(made), "Storage.Seal outside tx")
	meanwhile := func(change func(*files)) func(*files) {
		return func(f *files) { f.storage.meanwhile = func() { change(f) } }
	}
	editSource := func(change func(*domain.Asset)) func(*files) {
		return meanwhile(func(f *files) { f.edit(accessID(30), change) })
	}
	for _, tt := range []struct {
		name string
		make func(*files)
		want error
		// before are its steps before the transaction that publishes, and at
		// the last of publishing that it came to.
		before []string
		at     string
	}{
		{"its content is gone", func(f *files) { clear(f.storage.held) }, domain.ErrAssetObjectMissing, made, "Clock.Now"},
		{"the storage is down", func(f *files) { f.fail = "Storage.Seal" }, domain.AssetStorageUnavailable(), sealed, "Clock.Now"},
		{"sealed past its lease", meanwhile(func(f *files) { f.now = f.now.Add(domain.CandidateLease) }), domain.ErrAssetScopeChanged, sealed, "Clock.Now"},
		{"the file deleted meanwhile", editSource(func(a *domain.Asset) { a.MarkDeleted(domain.DeletionStamp{At: time.Unix(20, 0)}) }), domain.ErrAssetNotFound, sealed, "CredentialClock.Now"},
		{"the file's content in another object meanwhile", editSource(func(a *domain.Asset) { a.Metadata.Final.Key = objectKey('o', a.ID, 9) }), domain.ErrAssetScopeChanged, sealed, "Clock.Now"},
		{"the file's content of another checksum meanwhile", editSource(func(a *domain.Asset) { a.Metadata.Final.SHA256 = object{"other", "text/plain"}.sum() }), domain.ErrAssetScopeChanged, sealed, "Clock.Now"},
		{"the file's content of another version meanwhile", editSource(func(a *domain.Asset) { a.Metadata.Final.ETag = object{"other", "text/plain"}.etag() }), domain.ErrAssetScopeChanged, sealed, "Clock.Now"},
		{"the file bound elsewhere meanwhile", editSource(func(a *domain.Asset) { a.BoundAt = &a.CreatedAt }), domain.ErrAssetScopeChanged, sealed, "Clock.Now"},
		{"the file's content being reclaimed", editSource(func(a *domain.Asset) { a.Metadata.Final.Phase = domain.ObjectReclaiming }), domain.ErrAssetNotFound, sealed, "CredentialClock.Now"},
		// Its owner still sees such a file.
		{"the content of the caller's own file being reclaimed", func(f *files) {
			f.edit(accessID(30), func(a *domain.Asset) { a.Placement.UserID = f.actor.UserID })
			editSource(func(a *domain.Asset) { a.Metadata.Final.Phase = domain.ObjectReclaiming })(f)
		}, domain.ErrAssetScopeChanged, sealed, "Clock.Now"},
		{"the write fails", func(f *files) { f.fail = "SaveAsset uploaded" }, nil, sealed, "SaveAsset uploaded"},
		{"the binding fails", func(f *files) { f.fail = "BindAttachment" }, nil, sealed, "BindAttachment"},
		{"the event fails", func(f *files) { f.fail = "Publish" }, nil, sealed, "Publish"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := newFiles()
			f.published(accessID(30), "hello")
			f.edit(accessID(30), func(a *domain.Asset) { a.Placement.UserID = accessID(21) })
			tt.make(f)
			want := tt.want
			if want == nil {
				want = f.failure
			}
			got, err := f.duplicate(t, f.onTarget())
			if !errors.Is(err, want) || !reflect.DeepEqual(got, domain.Asset{}) {
				t.Errorf("copied %+v, %v; want %v", got, err, want)
			}
			f.wantRolledBack(t, err, slices.Concat(tt.before, sharedtest.Through(publishing, tt.at))...)
			if row := f.copied(t); !row.Uploaded && len(row.Metadata.Candidates) != 1 || f.storage.open != 0 {
				t.Errorf("left %+v and %d readers open; want the one attempt alone", row, f.storage.open)
			}
		})
	}
}

// The copy's own row may be changed too while its content is sealed.
func TestACopyChangedMeanwhileIsNotPublished(t *testing.T) {
	for _, tt := range []struct {
		name   string
		change func(*domain.Asset)
		want   error
	}{
		{"deleted", func(a *domain.Asset) { a.MarkDeleted(domain.DeletionStamp{At: time.Unix(20, 0)}) }, domain.ErrAssetNotFound},
		{"moved", func(a *domain.Asset) { a.Placement.WorkspaceID = accessID(41) }, domain.ErrAssetScopeChanged},
		{"bound", func(a *domain.Asset) { a.BoundAt = &a.CreatedAt }, domain.ErrAssetScopeChanged},
		{"uploaded", func(a *domain.Asset) { a.Uploaded = true }, domain.ErrAssetScopeChanged},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := newFiles()
			f.published(accessID(30), "hello")
			var changed uuid.UUID
			f.storage.meanwhile = func() { changed = f.copied(t).ID; f.edit(changed, tt.change) }
			if _, err := f.duplicate(t, f.onTarget()); !errors.Is(err, tt.want) || f.rows[changed].Metadata.Final != nil || len(f.events) != 0 {
				t.Errorf("copied: %v, leaving %+v; want %v and no content", err, f.rows[changed], tt.want)
			}
		})
	}
}

// A lease that runs out before the storage is asked is not used, by a
// confirmation or by a copy: the cleanup may be deleting its object.
func TestAnExpiredLeaseIsNotUsed(t *testing.T) {
	for _, tt := range []struct {
		name string
		use  func(*files) (domain.Asset, error)
	}{
		{"confirmed", func(f *files) (domain.Asset, error) { f.upload(accessID(30), "hello"); return f.complete(t) }},
		{"copied", func(f *files) (domain.Asset, error) {
			f.published(accessID(30), "hello")
			return f.duplicate(t, f.onTarget())
		}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := newFiles()
			f.tick = domain.CandidateLease
			if _, err := tt.use(f); !errors.Is(err, domain.ErrAssetScopeChanged) {
				t.Errorf("%s: %v; want %v", tt.name, err, domain.ErrAssetScopeChanged)
			}
			sharedtest.WantNone(t, f.log, "Storage.Inspect", "Storage.Seal")
		})
	}
}
