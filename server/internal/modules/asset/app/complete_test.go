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

func (f *files) complete(t *testing.T) (domain.Asset, error) {
	return NewComplete(CompleteDeps{Publication: f.publication(), Rows: f, Writer: f, Access: f.access(), Storage: f.sealing(), Objects: f.storage,
		SizeLimit: 100, OperationTimeout: time.Minute, RuntimeNow: f.runtimeNow}).Execute(f.as(t), accessID(30))
}

// The bytes uploaded are copied to an object of their own, which is the
// file's content from then on; the file is bound to its work item and told of
// at the business clock's moment. Confirming it again answers the same.
func TestAFileIsConfirmed(t *testing.T) {
	f := newFiles()
	before := f.upload(accessID(30), "hello")
	got, err := f.complete(t)
	if err != nil {
		t.Fatal(err)
	}
	at := time.Unix(29, 0)
	final := got.Metadata.Final
	if !got.Published() || final.Key.Kind() != 'o' || final.Key.AssetID() != got.ID || final.SHA256 != (object{content: "hello"}).sum() || final.ETag != (object{content: "hello"}).etag() {
		t.Fatalf("confirmed %+v with the content %+v, want its own object of what was uploaded", got, final)
	}
	if f.storage.held[final.Key].content != "hello" || len(got.Metadata.Candidates) != 0 || !reflect.DeepEqual(got.Metadata.Staging, before.Metadata.Staging) {
		t.Errorf("the storage holds %+v and the row %+v, want the upload left for the cleanup and no candidate", f.storage.held, got.Metadata)
	}
	if got.BoundAt == nil || !got.BoundAt.Equal(at) || !got.UpdatedAt.Equal(at) || got.UpdatedByID == nil || *got.UpdatedByID != f.actor.UserID || got.Width != nil {
		t.Errorf("confirmed %+v, want it bound by the caller at %v", got, at)
	}
	if !reflect.DeepEqual(f.rows[got.ID], got) {
		t.Errorf("answered %+v, stored %+v", got, f.rows[got.ID])
	}
	if len(f.events) != 1 || f.events[0].Type != domain.EventAttachmentAdded || f.events[0].Entity.ID != got.ID || *f.events[0].Changes[0].NewID != f.source.ID {
		t.Errorf("events %+v, want the attachment added to its work item", f.events)
	}
	f.log = nil
	again, err := f.complete(t)
	if err != nil || !reflect.DeepEqual(again, got) || len(f.events) != 1 {
		t.Errorf("confirmed again: %+v, %v with events %+v; want the same file and no other event", again, err, f.events)
	}
	want := []string{"find", "begin", "lock", "end"} // one transaction, in which nothing is written
	if steps := f.only("find", "begin", "lock", "save pending", "save uploaded", "bind", "seal", "end"); !slices.Equal(steps, want) {
		t.Errorf("confirmed again by %q, want %q", steps, want)
	}
}

// An image is confirmed with its measures, and is not bound: what shows it is
// to name it.
func TestAnImageIsConfirmedUnbound(t *testing.T) {
	f := newFiles()
	f.upload(accessID(30), "picture")
	f.edit(accessID(30), func(a *domain.Asset) { a.Purpose = domain.IssueDescription })
	got, err := f.complete(t)
	if err != nil || !got.Published() || got.Width == nil || *got.Width != 2 || *got.Height != 3 || got.BoundAt != nil || len(f.events) != 0 {
		t.Errorf("confirmed %+v, %v with events %+v; want a 2 by 3 image, unbound", got, err, f.events)
	}
}

// Of two confirmations at once the first to finish publishes its object, and
// the other answers the same file, whether or not the storage served it. The
// other's object stays recorded, for the cleanup.
func TestOneOfTwoConfirmationsWins(t *testing.T) {
	for _, tt := range []struct{ name, failing string }{{"both sealed", ""}, {"the loser's storage failed", "head o"}} {
		t.Run(tt.name, func(t *testing.T) {
			f := newFiles()
			f.upload(accessID(30), "hello")
			var winner domain.Asset
			f.storage.meanwhile = func() {
				f.storage.meanwhile = nil
				var err error
				if winner, err = f.complete(t); err != nil {
					t.Fatal(err)
				}
				f.fail = tt.failing
			}
			loser, err := f.complete(t)
			if err != nil || !reflect.DeepEqual(loser, winner) || !reflect.DeepEqual(f.rows[winner.ID], winner) || len(f.events) != 1 {
				t.Fatalf("the loser answers %+v, %v after %+v, with events %+v; want the winner's file and its one event", loser, err, winner, f.events)
			}
			if left := winner.Metadata.Candidates; len(left) != 1 || left[0].Key == winner.Metadata.Final.Key {
				t.Errorf("recorded besides the content: %+v, want the loser's object", left)
			}
		})
	}
}

// What goes wrong with the content is the answer, publishes nothing, and
// leaves the attempt's object recorded: it may be there.
func TestAConfirmationThatFailsLeavesItsAttempt(t *testing.T) {
	staged := objectKey('u', accessID(30), 1)
	for _, tt := range []struct {
		name string
		make func(*files)
		want error
	}{
		{"nothing was uploaded", func(f *files) { delete(f.storage.held, staged) }, domain.ErrAssetObjectMissing},
		{"another size", func(f *files) { f.storage.held[staged] = object{"hello!", "text/plain"} }, domain.ErrAssetContentInvalid},
		{"another type", func(f *files) { f.storage.held[staged] = object{"hello", "text/html"} }, domain.ErrAssetContentInvalid},
		{"another upload while it is read", func(f *files) {
			f.storage.meanwhile = func() { f.storage.held[staged] = object{"jelly", "text/plain"} }
		}, domain.ErrAssetObjectChanged},
		{"the storage is down", func(f *files) { f.fail = "seal" }, domain.AssetStorageUnavailable()},
		{"the copy cannot be read", func(f *files) { f.fail = "open o" }, domain.AssetStorageUnavailable()},
		{"sealed past its lease", func(f *files) {
			f.storage.meanwhile = func() { f.now = f.now.Add(domain.CandidateLease) }
		}, domain.ErrAssetScopeChanged},
		{"deleted meanwhile", func(f *files) {
			f.storage.meanwhile = func() {
				f.edit(accessID(30), func(a *domain.Asset) { a.MarkDeleted(domain.DeletionStamp{At: time.Unix(20, 0)}) })
			}
		}, domain.ErrAssetNotFound},
		{"its attempt reclaimed meanwhile", func(f *files) {
			f.storage.meanwhile = func() {
				f.edit(accessID(30), func(a *domain.Asset) { a.Metadata.Candidates[0].Phase = domain.ObjectReclaiming })
			}
		}, domain.ErrAssetScopeChanged},
		{"the write fails", func(f *files) { f.fail = "save uploaded" }, nil},
		{"the binding fails", func(f *files) { f.fail = "bind" }, nil},
		{"the event fails", func(f *files) { f.fail = "publish" }, nil},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := newFiles()
			f.upload(accessID(30), "hello")
			tt.make(f)
			want := tt.want
			if want == nil {
				want = f.failure
			}
			got, err := f.complete(t)
			if !errors.Is(err, want) || !reflect.DeepEqual(got, domain.Asset{}) {
				t.Errorf("confirmed %+v, %v; want %v", got, err, want)
			}
			row := f.rows[accessID(30)]
			if row.Uploaded || row.Metadata.Final != nil || row.BoundAt != nil || len(row.Metadata.Candidates) != 1 || row.Metadata.Staging == nil || len(f.events) != 0 {
				t.Errorf("left %+v and events %+v, want the upload and the one attempt", row, f.events)
			}
			if f.storage.open != 0 {
				t.Errorf("%d readers left open", f.storage.open)
			}
		})
	}
}

// A confirmation refused before it asks the storage records no attempt.
func TestAConfirmationIsRefused(t *testing.T) {
	for _, tt := range []struct {
		name string
		make func(*files)
		want error
	}{
		{"nobody", func(f *files) { f.actor = shared.Actor{} }, shared.Unauthenticated()},
		{"another's upload", func(f *files) { f.actor.UserID = accessID(21) }, domain.ErrAssetNotFound},
		{"no such file", func(f *files) { clear(f.rows) }, domain.ErrAssetNotFound},
		{"over the limit since", func(f *files) { f.edit(accessID(30), func(a *domain.Asset) { a.Size = 101 }) }, domain.ErrAssetTooLarge},
		{"its upload already reclaimed", func(f *files) { f.edit(accessID(30), func(a *domain.Asset) { a.Metadata.Staging = nil }) }, domain.ErrAssetObjectMissing},
		{"its upload being reclaimed", func(f *files) {
			f.edit(accessID(30), func(a *domain.Asset) { a.Metadata.Staging.Phase = domain.ObjectReclaiming })
		}, domain.ErrAssetObjectMissing},
		{"on another work item than its host", func(f *files) { f.edit(accessID(30), func(a *domain.Asset) { a.Placement.IssueID = accessID(41) }) }, domain.ErrAssetScopeChanged},
		{"bound meanwhile", (*files).boundMeanwhile, domain.ErrAssetScopeChanged},
		{"the credential is refused", func(f *files) { f.fail = "caller" }, nil},
		{"the attempt is not recorded", func(f *files) { f.fail = "save pending" }, nil},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := newFiles()
			f.upload(accessID(30), "hello")
			tt.make(f)
			want := tt.want
			if want == nil {
				want = f.failure
			}
			if got, err := f.complete(t); !errors.Is(err, want) || !reflect.DeepEqual(got, domain.Asset{}) {
				t.Errorf("confirmed %+v, %v; want %v", got, err, want)
			}
			if row := f.rows[accessID(30)]; len(row.Metadata.Candidates) != 0 || slices.Contains(f.log, "head u") {
				t.Errorf("left %+v by %q; want no attempt and the storage not asked", row, f.log)
			}
		})
	}
}

// attempts records as many failed attempts at the file as it keeps, each safe
// to reclaim ten seconds after the one before it, the first at from.
func (f *files) attempts(from time.Time) (keys []domain.ObjectKey) {
	f.edit(accessID(30), func(a *domain.Asset) {
		for i := range domain.MaxCandidates {
			key := objectKey('o', a.ID, byte(50+i))
			f.storage.held[key] = object{"hello", "text/plain"}
			safe := from.Add(time.Duration(i) * 10 * time.Second)
			a.Metadata.Candidates = append(a.Metadata.Candidates, domain.Candidate{LeaseUntil: safe.Add(-domain.CandidateSettleGrace),
				ObjectRecord: domain.ObjectRecord{Key: key, Phase: domain.ObjectActive, SafeAfter: safe, Size: a.Size, ContentType: a.ContentType}})
			keys = append(keys, key)
		}
	})
	return keys
}

// With every slot a failed attempt's, the next confirmation is to wait for
// the first that may be reclaimed; once some may, it deletes their objects
// itself and goes on, and leaves the others.
func TestAConfirmationReclaimsWhatFailedBefore(t *testing.T) {
	f := newFiles()
	f.upload(accessID(30), "hello")
	keys := f.attempts(f.now.Add(7 * time.Second))
	var busy *shared.Error
	if _, err := f.complete(t); !errors.As(err, &busy) || busy.Code != "asset.busy" || busy.RetryDelay != 7*time.Second || slices.Contains(f.log, "delete object") {
		t.Fatalf("with all attempts still leased: %+v by %q, want asset.busy for 7s", err, f.log)
	}
	f.now = f.now.Add(18 * time.Second) // past the first two
	f.fail = "delete object"
	if _, err := f.complete(t); !errors.Is(err, domain.AssetStorageUnavailable()) {
		t.Fatalf("with a storage that deletes nothing: %v, want %v", err, domain.AssetStorageUnavailable())
	}
	recorded := func() (phases []domain.ObjectPhase) {
		for _, c := range f.rows[accessID(30)].Metadata.Candidates {
			phases = append(phases, c.Phase)
		}
		return phases
	}
	if want := []domain.ObjectPhase{domain.ObjectReclaiming, domain.ObjectReclaiming, domain.ObjectActive}; !slices.Equal(recorded(), want) {
		t.Fatalf("the attempts are %q after it, want %q", recorded(), want)
	}
	f.fail = ""
	got, err := f.complete(t)
	if err != nil || !got.Published() || len(got.Metadata.Candidates) != 1 || got.Metadata.Candidates[0].Key != keys[2] {
		t.Fatalf("confirmed %+v, %v; want it published, with the last attempt recorded alone", got, err)
	}
	for i, key := range keys {
		if _, there := f.storage.held[key]; there != (i == 2) {
			t.Errorf("the object of attempt %d is there: %t", i, there)
		}
	}
}
