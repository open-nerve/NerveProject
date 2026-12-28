package postgresadapter

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

func TestAttachmentPublicationWriterGuards(t *testing.T) {
	for _, tt := range []struct {
		name string
		set  assetState
		// draft writes in a draft's transaction, bare in none; stale gives the write another revision than the row's.
		// valid is whether it binds.
		draft, stale, bare, valid bool
	}{
		{name: "issue", set: unchanged, valid: true},
		{name: "comment", set: func(_ *testing.T, w assetWorld, a *domain.Asset) {
			a.Purpose = domain.CommentAttachment
			a.Placement.Scope = domain.Scope{Kind: domain.ScopeComment, ID: w.comment}
			a.Placement.CommentID = w.comment
		}, valid: true},
		{name: "draft", set: preparedAs(domain.ScopeDraft, domain.DraftIssueAttachment), draft: true, valid: true},
		{name: "pending", set: pending},
		{name: "deleted", set: deleted},
		{name: "bound", set: bound},
		{name: "wrong revision", set: unchanged, stale: true},
		{name: "description", set: func(_ *testing.T, _ assetWorld, a *domain.Asset) { a.Purpose = domain.IssueDescription }},
		{name: "new comment", set: func(_ *testing.T, _ assetWorld, a *domain.Asset) {
			a.Purpose = domain.CommentAttachment
			a.Placement.Scope.Kind = domain.ScopeNewComment
		}},
		{name: "missing final", set: missingFinal},
		{name: "reclaiming", set: reclaiming},
		{name: "without transaction", set: unchanged, bare: true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newAssetWorld(t)
			a := w.preparedImage(t, domain.ScopeIssue, domain.IssueAttachment)
			tt.set(t, w, &a)
			a = w.putImage(t, a)
			in := app.AttachmentBindingWrite{AssetID: a.ID, By: w.user, At: w.now.Add(time.Second), Revision: a.StorageRevision}
			if tt.stale {
				in.Revision++
			}
			var got domain.Asset
			var err error
			write := func(ctx context.Context) error { got, err = w.store.BindAttachment(ctx, in); return err }
			if tt.bare {
				err = write(t.Context())
			} else {
				err = contentTx(t, w, tt.draft, write)
			}
			if tt.valid {
				if err != nil || got.BoundAt == nil || !got.BoundAt.Equal(in.At) || !got.UpdatedAt.Equal(in.At) || got.UpdatedByID == nil || *got.UpdatedByID != in.By || got.StorageRevision != a.StorageRevision+1 || got.Placement != a.Placement || got.Purpose != a.Purpose || !reflect.DeepEqual(got.Metadata, a.Metadata) {
					t.Fatalf("ordinary binding lost stamp/immutability: %+v %v", got, err)
				}
			} else {
				if err == nil || (!tt.bare && !errors.Is(err, domain.ErrAssetScopeChanged)) {
					t.Fatalf("invalid publication accepted: %v", err)
				}
				after, err := w.store.FindAsset(t.Context(), a.ID)
				if err != nil || !reflect.DeepEqual(after, a) {
					t.Fatal("invalid publication changed row", err)
				}
			}
		})
	}
}
