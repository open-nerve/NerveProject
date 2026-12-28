package app

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// uploads grants the uploads a preparation asks for: each may take budget,
// and is signed until the moment asked for, or off by late.
type uploads struct {
	f      *files
	budget time.Duration
	late   time.Duration
	grants []domain.UploadGrant
}

func (u *uploads) TransferBudget(int64) (time.Duration, error) {
	u.f.log = append(u.f.log, "TransferBudget")
	return u.budget, u.f.failed("TransferBudget")
}
func (u *uploads) SignUpload(ctx context.Context, g domain.UploadGrant) (domain.SignedRequest, error) {
	u.grants = append(u.grants, g)
	return domain.SignedRequest{Method: "PUT", URL: "signed", ExpiresAt: g.ExpiresAt.Add(u.late)}, u.f.write(ctx, "SignUpload")
}

func (u *uploads) prepare(t *testing.T, in domain.NewAsset) (PreparedAsset, error) {
	return NewPrepare(PrepareDeps{Access: u.f.access(), Rows: u.f, Signer: u, Budget: u, SizeLimit: 100, UploadTTL: 10 * time.Minute, RuntimeNow: u.f.runtimeNow}).Execute(u.f.as(t), in)
}

func (f *files) report() domain.NewAsset {
	return domain.NewAsset{Purpose: domain.IssueAttachment, Scope: f.source, Name: "report.txt", Size: 5, ContentType: "text/plain"}
}

// A file asked for is the caller's row on its host, without content, and the
// signed upload of it: until a whole second, after which its object is kept
// for as long as an upload begun by then may still take.
func TestAFileIsPrepared(t *testing.T) {
	f := newFiles()
	f.now = f.now.Add(600 * time.Millisecond)
	u := &uploads{f: f, budget: 3 * time.Minute}
	got, err := u.prepare(t, f.report())
	if err != nil {
		t.Fatal(err)
	}
	at, by, expires := time.Unix(29, 0), f.actor.UserID, time.Unix(5600, 0).UTC()
	staging := got.Asset.Metadata.Staging
	if staging == nil || staging.Key.Kind() != 'u' || staging.Key.AssetID() != got.Asset.ID {
		t.Fatalf("prepared %+v, want a key of its own to upload to", got.Asset)
	}
	want := domain.Asset{ID: got.Asset.ID, Purpose: domain.IssueAttachment, Name: "report.txt", ContentType: "text/plain", Size: 5,
		Placement: f.hosts[f.source.ID].placement(by), CreatedAt: at, UpdatedAt: at, CreatedByID: &by, UpdatedByID: &by, UploadExpiresAt: &expires, StorageRevision: 1,
		Metadata: domain.StorageMetadata{SchemaVersion: 1, Origin: domain.OriginUpload, Candidates: []domain.Candidate{}, Staging: &domain.ObjectRecord{
			Key: staging.Key, Phase: domain.ObjectActive, SafeAfter: expires.Add(3*time.Minute + domain.CandidateSettleGrace), Size: 5, ContentType: "text/plain"}}}
	if !reflect.DeepEqual(got.Asset, want) || !reflect.DeepEqual(f.rows[want.ID], want) {
		t.Errorf("prepared %+v, stored %+v, want %+v", got.Asset, f.rows[want.ID], want)
	}
	if grant := (domain.UploadGrant{Key: staging.Key, Size: 5, ContentType: "text/plain", ExpiresAt: expires}); !reflect.DeepEqual(u.grants, []domain.UploadGrant{grant}) || got.Upload.URL != "signed" || !got.Upload.ExpiresAt.Equal(expires) {
		t.Errorf("signed %+v as %+v, want %+v", u.grants, got.Upload, grant)
	}
}

// A preparation that is refused, or that fails, leaves no row, a row made
// before it rolled back, and hands out no upload.
func TestAPreparationIsRefused(t *testing.T) {
	preparing := []string{"TransferBudget", "Begin", "CredentialClock.Now", "Clock.Now", "CreateAsset", "SignUpload"}
	for _, tt := range []struct {
		name string
		make func(*uploads, *domain.NewAsset)
		want error
		at   string // the last of preparing that it came to; none of them is ""
	}{
		{"nobody", func(u *uploads, _ *domain.NewAsset) { u.f.actor = shared.Actor{} }, shared.Unauthenticated(), ""},
		{"over the limit", func(_ *uploads, in *domain.NewAsset) { in.Size = 101 }, domain.ErrAssetTooLarge, ""},
		{"no image, for an image's use", func(_ *uploads, in *domain.NewAsset) { in.Purpose = domain.IssueDescription }, domain.ErrAssetTypeUnsupported, ""},
		{"signed until another moment", func(u *uploads, _ *domain.NewAsset) { u.late = time.Second }, domain.ErrInvalidUpload, "SignUpload"},
		{"no budget", func(u *uploads, _ *domain.NewAsset) { u.f.fail = "TransferBudget" }, nil, "TransferBudget"},
		{"the host may not be written", func(u *uploads, _ *domain.NewAsset) { u.f.fail = "Check " + u.f.source.ID.String() }, nil, "CredentialClock.Now"},
		{"the row is not made", func(u *uploads, _ *domain.NewAsset) { u.f.fail = "CreateAsset" }, nil, "CreateAsset"},
		{"it is not signed", func(u *uploads, _ *domain.NewAsset) { u.f.fail = "SignUpload" }, nil, "SignUpload"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := newFiles()
			u, in := &uploads{f: f}, f.report()
			tt.make(u, &in)
			want := tt.want
			if want == nil {
				want = f.failure
			}
			got, err := u.prepare(t, in)
			if !errors.Is(err, want) || !reflect.DeepEqual(got, PreparedAsset{}) {
				t.Errorf("prepared %+v, %v; want %v", got, err, want)
			}
			f.wantRolledBack(t, err, throughOr(preparing, tt.at)...)
		})
	}
	f := newFiles()
	in := f.report()
	in.Name, in.Size = "", 0
	var invalid *shared.Error
	if _, err := (&uploads{f: f}).prepare(t, in); !errors.As(err, &invalid) || invalid.Kind != shared.KindInvalid || len(invalid.Fields) != 2 || len(f.log) != 0 {
		t.Errorf("no name and no size: %+v by %q; want both refused at once", err, f.log)
	}
}
