package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/local"
	assetpg "github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

// A copy that the storage failed leaves nothing in the draft's way: it is not
// among the draft's unfinished files, and the draft is published, with the
// copy made next when there is one. The sweep then takes what the storage kept
// of the failed one.
func TestADraftIsPublishedAfterACopyThatFailed(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name   string
		seal   func(base *local.Store) assetSealFunc // the storage's sealing while it fails; nil is as it is
		gone   bool                                  // the source's content is
		status int
		code   string
		wrote  bool // the storage has the failed copy's object
	}{
		{"the storage is down", func(*local.Store) assetSealFunc {
			return func(context.Context, domain.ObjectKey, domain.ObjectKey, string) (domain.ObjectInfo, error) {
				return domain.ObjectInfo{}, errors.New("injected: the storage is down")
			}
		}, false, 503, "asset.storage_unavailable", false},
		{"the storage wrote it and its answer was lost", func(base *local.Store) assetSealFunc {
			return func(ctx context.Context, src, dst domain.ObjectKey, etag string) (domain.ObjectInfo, error) {
				if _, err := base.Seal(ctx, src, dst, etag); err != nil {
					return domain.ObjectInfo{}, err
				}
				return domain.ObjectInfo{}, errors.New("injected: the answer was lost")
			}
		}, false, 503, "asset.storage_unavailable", true},
		{"the content is gone", nil, true, 409, "asset.object_missing", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var failing atomic.Bool
			w, store := newAssetCompleteWorld(t, func(c *assetComponents) {
				if tc.seal == nil {
					return
				}
				base := c.store.(*local.Store)
				failed := tc.seal(base)
				c.sealing.Sealer = assetSealFunc(func(ctx context.Context, src, dst domain.ObjectKey, etag string) (domain.ObjectInfo, error) {
					if failing.Load() {
						return failed(ctx, src, dst, etag)
					}
					return base.Seal(ctx, src, dst, etag)
				})
			})
			source := uploadedAssetHTTP(t, w, "alice", "ISSUE_DESCRIPTION", attachmentScope("issue", w.newWorkItem(t)), "source.png", "image/png", assetTestPNG(t))
			d := createDraftHTTP(t, w, "alice", fmt.Sprintf(`{"project_id":%q,"payload":{"name":"Copied"}}`, w.web))
			copying := fmt.Sprintf(`{"purpose":"DRAFT_ISSUE_DESCRIPTION","scope":%s}`, attachmentScope("draft", d.ID))
			if tc.gone {
				if err := store.Delete(t.Context(), findAsset(t, w, source.Asset.ID).Metadata.Final.Key); err != nil {
					t.Fatal(err)
				}
			}

			failing.Store(true)
			raw := assetAPICall(t, w, "alice", "POST", duplicateAssetPath(source.Asset.ID), copying, tc.status)
			failing.Store(false)
			if problemCode(t, []byte(raw)) != tc.code {
				t.Fatal(raw)
			}
			listKeys(t, []byte(raw), "status", "code", "title", "detail")

			ids := queryIDs(t, w.pool, "SELECT id FROM file_assets WHERE id<>$1", source.Asset.ID)
			if len(ids) != 1 {
				t.Fatalf("the failed copy left the rows %v; want its own", ids)
			}
			failed := findAsset(t, w, ids[0])
			if failed.Uploaded || failed.Metadata.Origin != domain.OriginCopy || failed.Metadata.Final != nil || failed.Metadata.Staging != nil || len(failed.Metadata.Candidates) != 1 {
				t.Fatalf("the failed copy is %+v; want its one attempt recorded", failed)
			}
			if failed.DeletedAt == nil || failed.DeletedByID == nil || *failed.DeletedByID != w.ids["alice"] {
				t.Errorf("the failed copy is deleted at %v by %v; want it deleted by its maker", failed.DeletedAt, failed.DeletedByID)
			}
			attempt := failed.Metadata.Candidates[0].Key
			if _, err := store.Inspect(t.Context(), attempt); (err == nil) != tc.wrote {
				t.Fatalf("the failed copy's object: %v; want it in the storage: %t", err, tc.wrote)
			}
			if page := preparationsHTTP(t, w, "alice", d.ID, ""); len(page.Data) != 0 {
				t.Errorf("the draft's unfinished files are %+v; want none", page.Data)
			}

			images := []uuid.UUID{}
			if !tc.gone {
				var copied preparedAssetAnswer
				decodeAnswer(t, assetAPICall(t, w, "alice", "POST", duplicateAssetPath(source.Asset.ID), copying, 201), &copied.Asset)
				images = append(images, copied.Asset.ID)
			}
			draftRequest(t, w, "alice", "PATCH", draftPath(d.ID), draftPayloadBody(t, map[string]any{"name": "Copied", "description_html": issueImageHTML(images...)}), 200)
			var published storedIssue
			decodeAnswer(t, draftRequest(t, w, "alice", "POST", publishPath(d.ID), "", 201), &published)
			for _, id := range images {
				if _, content := readAssetHTTP(t, w, "alice", id); findAsset(t, w, id).Placement.IssueID != published.ID || !slices.Equal(content, assetTestPNG(t)) {
					t.Errorf("the second copy is not the published work item's, or not the source's content")
				}
			}

			kept := map[domain.ObjectKey]bool{}
			sweepAssets(t, w, store, time.Now(), func() time.Time { return time.Now().Add(2 * time.Minute) })
			for _, id := range append(images, source.Asset.ID) {
				kept[findAsset(t, w, id).Metadata.Final.Key] = !tc.gone
			}
			page, err := store.List(t.Context(), "", 100)
			if err != nil {
				t.Fatal(err)
			}
			for _, object := range page.Objects {
				if object.Key.Kind() == 'o' && !kept[object.Key] {
					t.Errorf("the storage still has %s, which no file's content is", object.Key)
				}
			}
			if swept := findAsset(t, w, failed.ID); len(swept.Metadata.Candidates) != 0 || !swept.DeletedAt.Equal(*failed.DeletedAt) {
				t.Errorf("after the sweep the failed copy is %+v; want its attempt taken and its deletion as it was", swept)
			}
		})
	}
}

// The retry of a copy whose request failed is a copy of its own: the one
// failing takes nothing from the one under way, whose draft waits for it.
func TestAFailedCopyLeavesItsRetryAlone(t *testing.T) {
	t.Parallel()
	w, copying := newCopyingWorld(t)
	first, second := copying.start(), copying.start()
	first.attempt.resume(errors.New("injected: the storage failed the first"))
	first.answered(503, "asset.storage_unavailable")
	if page := preparationsHTTP(t, w, "alice", copying.draft, ""); len(page.Data) != 1 || page.Data[0].ID != second.attempt.key.AssetID() {
		t.Fatalf("the draft's unfinished files are %+v; want the second copy alone", page.Data)
	}
	if raw := draftRequest(t, w, "alice", "POST", publishPath(copying.draft), "", 409); problemCode(t, []byte(raw)) != "asset.not_uploaded" {
		t.Fatal(raw)
	}
	second.attempt.resume(nil)
	second.answered(201, "")
	var published struct {
		AttachmentCount int64 `json:"attachment_count"`
	}
	decodeAnswer(t, draftRequest(t, w, "alice", "POST", publishPath(copying.draft), "", 201), &published)
	if published.AttachmentCount != 1 {
		t.Errorf("published with %d attachments; want the second copy", published.AttachmentCount)
	}
}

// A copy that nothing ended, as when nerve is killed amid it, is among the
// draft's unfinished files, by whose list its maker finds it: he discards it,
// or the sweep deletes it once its attempt is over, and the draft is
// published. A copying that comes back after that publishes nothing.
func TestACopyCutOffIsDiscardedOrSwept(t *testing.T) {
	t.Parallel()
	for _, swept := range []bool{false, true} {
		t.Run(fmt.Sprintf("swept=%t", swept), func(t *testing.T) {
			w, copying := newCopyingWorld(t)
			cut := copying.start()
			page := preparationsHTTP(t, w, "alice", copying.draft, "")
			if len(page.Data) != 1 || page.Data[0].ID == copying.source || page.Data[0].State != "pending" || page.Data[0].Name != "source.txt" {
				t.Fatalf("the draft's unfinished files are %+v; want the copy", page.Data)
			}
			id := page.Data[0].ID
			if row := findAsset(t, w, id); row.Metadata.Origin != domain.OriginCopy || len(row.Metadata.Candidates) != 1 || row.Metadata.Candidates[0].Key != cut.attempt.key || row.Metadata.Final != nil || row.Metadata.Staging != nil {
				t.Fatalf("the copy is %+v; want its one attempt recorded", row)
			}
			if raw := draftRequest(t, w, "alice", "POST", publishPath(copying.draft), "", 409); problemCode(t, []byte(raw)) != "asset.not_uploaded" {
				t.Fatal(raw)
			}
			if swept {
				sweepAssets(t, w, copying.store, time.Now(), time.Now) // while it may still be written
				if row := findAsset(t, w, id); row.DeletedAt != nil || len(row.Metadata.Candidates) != 1 {
					t.Fatalf("a sweep during the copying left %+v; want it as it was", row)
				}
				sweepAssets(t, w, copying.store, time.Now(), func() time.Time { return time.Now().Add(2 * time.Minute) })
				if _, err := copying.store.Inspect(t.Context(), cut.attempt.key); !errors.Is(err, domain.ErrObjectNotFound) {
					t.Errorf("the attempt's object after the sweep: %v; want it deleted", err)
				}
			} else {
				assetAPICall(t, w, "alice", "DELETE", "/api/v0/assets/"+id.String(), "", 204)
			}
			ended := findAsset(t, w, id)
			if ended.DeletedAt == nil || (ended.DeletedByID == nil) != swept || (len(ended.Metadata.Candidates) == 0) != swept {
				t.Fatalf("the copy is %+v; want it deleted, by nobody and its attempt taken when swept: %t", ended, swept)
			}
			draftRequest(t, w, "alice", "POST", publishPath(copying.draft), "", 201)
			cut.attempt.resume(nil)
			cut.answered(404, "asset.not_found")
			if row := findAsset(t, w, id); row.StorageRevision != ended.StorageRevision || row.Uploaded {
				t.Errorf("the copying that came back left %+v; want %+v", row, ended)
			}
			if _, content := readAssetHTTP(t, w, "alice", copying.source); string(content) != "source bytes" {
				t.Errorf("the source reads %q afterwards", content)
			}
		})
	}
}

// copyingWorld is a file that alice copies to a draft of hers as an attachment,
// each copying held once the storage has the copy's object.
type copyingWorld struct {
	source, draft uuid.UUID
	store         *local.Store
	start         func() heldCopy
}
type heldCopy struct {
	attempt  *assetSealAttempt
	answered func(status int, code string)
}

func newCopyingWorld(t *testing.T) (issueWorld, copyingWorld) {
	t.Helper()
	var holding atomic.Bool
	attempts := make(chan *assetSealAttempt, 1)
	w, store := newAssetCompleteWorld(t, func(c *assetComponents) {
		base := c.store
		held := controlledAssetSeal(base, attempts)
		c.sealing.Sealer = assetSealFunc(func(ctx context.Context, src, dst domain.ObjectKey, etag string) (domain.ObjectInfo, error) {
			if holding.Load() {
				return held(ctx, src, dst, etag)
			}
			return base.Seal(ctx, src, dst, etag)
		})
	})
	source := uploadedAssetHTTP(t, w, "alice", "ISSUE_ATTACHMENT", attachmentScope("issue", w.newWorkItem(t)), "source.txt", "text/plain", []byte("source bytes"))
	d := createDraftHTTP(t, w, "alice", fmt.Sprintf(`{"project_id":%q,"payload":{"name":"Copied"}}`, w.web))
	holding.Store(true)
	return w, copyingWorld{source: source.Asset.ID, draft: d.ID, store: store, start: func() heldCopy {
		t.Helper()
		req := newRequest(t, "POST", w.base+duplicateAssetPath(source.Asset.ID), w.tokens["alice"], []byte(fmt.Sprintf(`{"purpose":"DRAFT_ISSUE_ATTACHMENT","scope":%s}`, attachmentScope("draft", d.ID))))
		response := sendInBackground(req)
		return heldCopy{awaitAssetSeal(t, attempts, response), func(status int, code string) {
			t.Helper()
			got := receiveWithin(t, response, 5*time.Second, "the copy")
			if got.err != nil || got.res.StatusCode != status || code != "" && problemCode(t, got.body) != code {
				t.Fatalf("the copy answered %+v; want %d %s", got, status, code)
			}
			w.contract.CheckResponse(t, req, got.res)
		}}
	}}
}

func findAsset(t *testing.T, w issueWorld, id uuid.UUID) domain.Asset {
	t.Helper()
	a, err := assetpg.New(w.pool).FindAsset(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	return a
}
