package bootstrap

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"math"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"

	assetpg "github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

func prepareAssetHTTP(t *testing.T, w issueWorld, actor, purpose, scope, name, contentType string, size int) preparedAssetAnswer {
	t.Helper()
	var got preparedAssetAnswer
	decodeAnswer(t, assetAPICall(t, w, actor, "POST", "/api/v0/assets", assetPrepareBody(purpose, scope, name, contentType, int64(size)), 201), &got)
	return got
}
func putAssetHTTP(t *testing.T, w issueWorld, prepared preparedAssetAnswer, data []byte, status int) {
	t.Helper()
	assetRequest(t, w.base, prepared.uploadRequest(), string(data), status)
}
func readAssetHTTP(t *testing.T, w issueWorld, actor string, id uuid.UUID) (*http.Response, []byte) {
	t.Helper()
	var content struct {
		URL string `json:"url"`
	}
	decodeAnswer(t, assetAPICall(t, w, actor, "GET", "/api/v0/assets/"+id.String()+"/content", "", 200), &content)
	base, err := url.Parse(w.base)
	if err != nil {
		t.Fatal(err)
	}
	address, err := base.Parse(content.URL)
	if err != nil {
		t.Fatal(err)
	}
	res, data := send(t, newRequest(t, "GET", address.String(), "", nil))
	if res.StatusCode != 200 {
		t.Fatalf("signed GET = %d %s", res.StatusCode, data)
	}
	return res, data
}
func completeAssetPath(id uuid.UUID) string { return "/api/v0/assets/" + id.String() + "/complete" }

func assetTestPNG(t *testing.T) []byte {
	t.Helper()
	var out bytes.Buffer
	im := image.NewNRGBA(image.Rect(0, 0, 2, 3))
	im.SetNRGBA(1, 2, color.NRGBA{R: 30, G: 50, B: 70, A: 255})
	if err := png.Encode(&out, im); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

// A response-only implementation cannot satisfy the signed GET, database
// proof, repeated-call audit and old PUT assertions against real local bytes.
func TestAssetCompleteRealBytes(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	item := w.newWorkItem(t)
	for _, tc := range []struct {
		name, purpose, scope, contentType, disposition string
		data                                           []byte
		image                                          bool
	}{
		{"attachment", "ISSUE_ATTACHMENT", fmt.Sprintf(`{"kind":"issue","id":%q}`, item), "text/plain", "attachment;", []byte("hello immutable world"), false},
		{"avatar", "USER_AVATAR", `{"kind":"user"}`, "image/png", "inline;", assetTestPNG(t), true},
		{"image attachment", "ISSUE_ATTACHMENT", fmt.Sprintf(`{"kind":"issue","id":%q}`, item), "image/png", "attachment;", assetTestPNG(t), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			prepared := prepareAssetHTTP(t, w, "alice", tc.purpose, tc.scope, "private-file", tc.contentType, len(tc.data))
			putAssetHTTP(t, w, prepared, tc.data, 204)
			body := assetAPICall(t, w, "alice", "POST", completeAssetPath(prepared.Asset.ID), `{}`, 200)
			got := prepared.Asset
			decodeAnswer(t, body, &got)
			row, err := assetpg.New(w.pool).FindAsset(t.Context(), got.ID)
			if err != nil {
				t.Fatal(err)
			}
			digest := sha256.Sum256(tc.data)
			if got.ID != prepared.Asset.ID || got.State != "uploaded" || got.IsBound != (tc.purpose == "ISSUE_ATTACHMENT") || !row.Uploaded || row.Metadata.Final == nil || row.Metadata.Staging == nil || len(row.Metadata.Candidates) != 0 ||
				row.Metadata.Final.Key.Kind() != 'o' || row.Metadata.Final.Key.AssetID() != row.ID || row.Metadata.Final.SHA256 != hex.EncodeToString(digest[:]) || row.Metadata.Final.ETag == "" {
				t.Fatalf("not a verified immutable result: API=%s row=%+v", body, row)
			}
			if tc.image {
				if got.Width == nil || got.Height == nil || *got.Width != 2 || *got.Height != 3 {
					t.Fatalf("wrong dimensions: %s", body)
				}
			} else if got.Width != nil || got.Height != nil {
				t.Fatalf("attachment unexpectedly image-validated: %s", body)
			}
			response, data := readAssetHTTP(t, w, "alice", got.ID)
			if !bytes.Equal(data, tc.data) || response.Header.Get("Content-Type") != tc.contentType || !strings.HasPrefix(response.Header.Get("Content-Disposition"), tc.disposition) {
				t.Fatalf("read bytes/disposition differ: %q %v", data, response.Header)
			}
			if again := assetAPICall(t, w, "alice", "POST", completeAssetPath(got.ID), `{}`, 200); again != body {
				t.Fatalf("repeat changed public result: %s / %s", body, again)
			}
			after, err := assetpg.New(w.pool).FindAsset(t.Context(), got.ID)
			if err != nil || !reflect.DeepEqual(row, after) {
				t.Fatalf("repeat changed final, candidates or audit: before=%+v after=%+v err=%v", row, after, err)
			}
			putAssetHTTP(t, w, prepared, bytes.Repeat([]byte{'x'}, len(tc.data)), 409)
			_, data = readAssetHTTP(t, w, "alice", got.ID)
			if !bytes.Equal(data, tc.data) {
				t.Fatal("old upload changed the published object")
			}
		})
	}
}

func TestAssetCompleteRefusalsPreserveRecovery(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	for _, tc := range []struct {
		name   string
		data   []byte
		status int
		code   string
	}{
		{"missing staging", nil, 409, "asset.object_missing"},
		{"fake png", []byte("not an image"), 422, "asset.content_invalid"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			prepared := prepareAssetHTTP(t, w, "alice", "USER_AVATAR", `{"kind":"user"}`, "x.png", "image/png", max(1, len(tc.data)))
			if tc.data != nil {
				putAssetHTTP(t, w, prepared, tc.data, 204)
			}
			for range 3 {
				body := assetAPICall(t, w, "alice", "POST", completeAssetPath(prepared.Asset.ID), `{}`, tc.status)
				if problemCode(t, []byte(body)) != tc.code {
					t.Fatal(body)
				}
			}
			row, err := assetpg.New(w.pool).FindAsset(t.Context(), prepared.Asset.ID)
			if err != nil || row.Uploaded || row.Metadata.Final != nil || row.Metadata.Staging == nil || len(row.Metadata.Candidates) != 3 {
				t.Fatalf("failed validation lost recovery: %+v %v", row, err)
			}
			seen := map[domain.ObjectKey]bool{}
			for _, candidate := range row.Metadata.Candidates {
				if seen[candidate.Key] || candidate.Key.AssetID() != row.ID || candidate.Key.Kind() != 'o' {
					t.Fatal("candidate key reused or belongs to another asset")
				}
				seen[candidate.Key] = true
			}
			// The wait is till the first of them can be reclaimed, in whole seconds from some moment of the request.
			first := slices.MinFunc(row.Metadata.Candidates, func(a, b domain.Candidate) int { return a.SafeAfter.Compare(b.SafeAfter) }).SafeAfter
			until := func(from time.Time) int { return int(math.Ceil(first.Sub(from).Seconds())) }
			req := newRequest(t, "POST", w.base+completeAssetPath(row.ID), w.tokens["alice"], []byte(`{}`))
			most := until(time.Now())
			res, body := send(t, req)
			least := until(time.Now())
			w.contract.CheckResponse(t, req, res)
			wait, _ := strconv.Atoi(res.Header.Get("Retry-After"))
			if res.StatusCode != 503 || wait < least || wait > most || most > 60 || problemCode(t, body) != "asset.busy" {
				t.Fatalf("full candidate set: %d %s %v; want a wait from %d to %d s", res.StatusCode, body, res.Header, least, most)
			}
			if refusal := assetAPICall(t, w, "bob", "POST", completeAssetPath(row.ID), `{}`, 404); problemCode(t, []byte(refusal)) != "asset.not_found" {
				t.Fatal(refusal)
			}
			for _, body := range []string{`{"unexpected":true}`, `[]`, `null`, ""} {
				assetAPICall(t, w, "alice", "POST", completeAssetPath(row.ID), body, 400)
			}
		})
	}
}

// A file whose confirmations failed, as many as it keeps candidates of, is
// confirmed once those are past their moment: the confirmation reclaims them
// itself, with what they left in the storage, and does not wait for the
// hourly cleanup. While the storage fails at that, it says so and keeps them.
func TestAFileIsConfirmedOnceItsFailedAttemptsAreOver(t *testing.T) {
	t.Parallel()
	var root string
	url := pgtest.NewDatabase(t)
	w := newIssueWorldOn(t, url, openPool(t, url), func(c *config.Config) { root = c.Files.Local.Root })
	data := []byte("the storage is well again")
	prepared := prepareAssetHTTP(t, w, "alice", "ISSUE_ATTACHMENT", fmt.Sprintf(`{"kind":"issue","id":%q}`, w.newWorkItem(t)), "report.txt", "text/plain", len(data))
	path := completeAssetPath(prepared.Asset.ID)
	for range domain.MaxCandidates {
		assetAPICall(t, w, "alice", "POST", path, `{}`, 409)
	}
	putAssetHTTP(t, w, prepared, data, 204)
	assetAPICall(t, w, "alice", "POST", path, `{}`, 503)

	if tag, err := w.pool.Exec(t.Context(), `UPDATE file_assets SET storage_metadata = jsonb_set(storage_metadata, '{candidates}', (
		SELECT jsonb_agg(c || jsonb_build_object('lease_until', (c->>'lease_until')::timestamptz - interval '1 minute', 'safe_after', (c->>'safe_after')::timestamptz - interval '1 minute'))
		FROM jsonb_array_elements(storage_metadata->'candidates') AS c)) WHERE id = $1`, prepared.Asset.ID); err != nil || tag.RowsAffected() != 1 {
		t.Fatal(tag, err)
	}
	row, err := assetpg.New(w.pool).FindAsset(t.Context(), prepared.Asset.ID)
	if err != nil {
		t.Fatal(err)
	}
	object := func(key domain.ObjectKey) string { return filepath.Join(root, "objects", string(key)) }
	left := object(row.Metadata.Candidates[1].Key)
	if err := os.CopyFS(left, os.DirFS(object(row.Metadata.Staging.Key))); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(left, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(left, 0o700) })
	if body := assetAPICall(t, w, "alice", "POST", path, `{}`, 503); problemCode(t, []byte(body)) != "asset.storage_unavailable" {
		t.Fatal(body)
	}
	if row, err = assetpg.New(w.pool).FindAsset(t.Context(), prepared.Asset.ID); err != nil || len(row.Metadata.Candidates) != domain.MaxCandidates {
		t.Fatalf("a reclaim the storage failed at lost its candidates: %+v, %v", row.Metadata, err)
	}
	if err := os.Chmod(left, 0o700); err != nil {
		t.Fatal(err)
	}
	assetAPICall(t, w, "alice", "POST", path, `{}`, 200)
	if row, err = assetpg.New(w.pool).FindAsset(t.Context(), prepared.Asset.ID); err != nil || !row.Uploaded || len(row.Metadata.Candidates) != 0 {
		t.Fatalf("confirmed as %+v, %v; want it uploaded without a candidate", row, err)
	}
	if _, err := os.Stat(left); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("the object of the failed attempt is still there: %v", err)
	}
	if _, got := readAssetHTTP(t, w, "alice", prepared.Asset.ID); !bytes.Equal(got, data) {
		t.Errorf("read %q, want %q", got, data)
	}
}
