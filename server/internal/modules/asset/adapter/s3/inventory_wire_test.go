package s3

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func wireInventoryStore(t *testing.T, body string, calls *atomic.Int32) *Store {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("list-type") != "2" {
			versionReply(w, r, "")
			return
		}
		if calls != nil {
			calls.Add(1)
		}
		if r.URL.Query().Get("prefix") != "test/" || r.URL.Query().Get("max-keys") == "" || r.URL.Query().Has("delimiter") {
			t.Error("list request omitted exact prefix/page bound or grouped objects")
		}
		w.Header().Set("Content-Type", "application/xml")
		// A chunked response must be bounded too, not just Content-Length.
		w.(http.Flusher).Flush()
		_, _ = io.WriteString(w, body)
	}))
	t.Cleanup(srv.Close)
	s, err := New(t.Context(), testConfig(srv.URL), Deps{RuntimeNow: time.Now})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.Close() })
	return s
}

func inventoryEntry(key string) string {
	return "<Contents><Key>" + key + "</Key><LastModified>2026-11-03T00:00:00Z</LastModified><ETag>&quot;opaque&quot;</ETag><Size>3</Size></Contents>"
}
func inventoryDocument(contents, tail string) string {
	return "<ListBucketResult>" + contents + tail + "</ListBucketResult>"
}

func inventoryWire(t *testing.T) {
	a, b := "test/"+string(objectKey(t, 'o')), "test/"+string(objectKey(t, 'u'))
	one := inventoryEntry(a)
	for _, tc := range []struct {
		name, content, tail, token string
		limit                      int
		next                       string // the next page's token; an error's is not looked at
		wantError                  bool
	}{
		{"empty exhausted", "", "<IsTruncated>false</IsTruncated>", "", 1, "", false},
		{"opaque token", one, "<IsTruncated>true</IsTruncated><NextContinuationToken>opaque+/=token</NextContinuationToken>", "input+/=token", 1, "opaque+/=token", false},
		{"missing truncation state", one, "", "", 1, "", true},
		{"truncated without token", one, "<IsTruncated>true</IsTruncated>", "", 1, "", true},
		{"truncated without token after a page", one, "<IsTruncated>true</IsTruncated>", "input", 1, "", true},
		{"empty truncated page", "", "<IsTruncated>true</IsTruncated><NextContinuationToken>next</NextContinuationToken>", "", 1, "", true},
		{"repeated token", one, "<IsTruncated>true</IsTruncated><NextContinuationToken>same</NextContinuationToken>", "same", 1, "", true},
		{"token after exhaustion", one, "<IsTruncated>false</IsTruncated><NextContinuationToken>next</NextContinuationToken>", "", 1, "", true},
		{"large output token", one, "<IsTruncated>true</IsTruncated><NextContinuationToken>" + strings.Repeat("x", 8193) + "</NextContinuationToken>", "", 1, "", true},
		{"says what it answers", one, "<IsTruncated>false</IsTruncated><Name>nerve-test</Name><Prefix>test/</Prefix><KeyCount>1</KeyCount><MaxKeys>1</MaxKeys>", "", 1, "", false},
		{"of another bucket", one, "<IsTruncated>false</IsTruncated><Name>another</Name>", "", 1, "", true},
		{"of another prefix", one, "<IsTruncated>false</IsTruncated><Prefix>neighbor/</Prefix>", "", 1, "", true},
		{"of another count", one, "<IsTruncated>false</IsTruncated><KeyCount>2</KeyCount>", "", 1, "", true},
		{"of a larger page", one, "<IsTruncated>false</IsTruncated><MaxKeys>2</MaxKeys>", "", 1, "", true},
		{"of an empty page", one, "<IsTruncated>false</IsTruncated><MaxKeys>0</MaxKeys>", "", 1, "", true},
		{"outside prefix", inventoryEntry("neighbor/" + string(objectKey(t, 'o'))), "<IsTruncated>false</IsTruncated>", "", 1, "", true},
		{"invalid layout", inventoryEntry(a + "/data"), "<IsTruncated>false</IsTruncated>", "", 1, "", true},
		{"missing key", strings.Replace(one, "<Key>"+a+"</Key>", "", 1), "<IsTruncated>false</IsTruncated>", "", 1, "", true},
		{"duplicate", one + one, "<IsTruncated>false</IsTruncated>", "", 2, "", true},
		{"descending", inventoryEntry(b) + one, "<IsTruncated>false</IsTruncated>", "", 2, "", true},
		{"over page", one + inventoryEntry(b), "<IsTruncated>false</IsTruncated>", "", 1, "", true},
		{"negative size", strings.Replace(one, "<Size>3</Size>", "<Size>-1</Size>", 1), "<IsTruncated>false</IsTruncated>", "", 1, "", true},
		{"missing size", strings.Replace(one, "<Size>3</Size>", "", 1), "<IsTruncated>false</IsTruncated>", "", 1, "", true},
		{"zero size", strings.Replace(one, "<Size>3</Size>", "<Size>0</Size>", 1), "<IsTruncated>false</IsTruncated>", "", 1, "", true},
		{"oversize", strings.Replace(one, "<Size>3</Size>", "<Size>104857601</Size>", 1), "<IsTruncated>false</IsTruncated>", "", 1, "", true},
		{"invalid etag", strings.Replace(one, "&quot;opaque&quot;", "*", 1), "<IsTruncated>false</IsTruncated>", "", 1, "", true},
		{"missing time", strings.Replace(one, "<LastModified>2026-11-03T00:00:00Z</LastModified>", "", 1), "<IsTruncated>false</IsTruncated>", "", 1, "", true},
		{"unexpected directories", one + "<CommonPrefixes><Prefix>test/directory/</Prefix></CommonPrefixes>", "<IsTruncated>false</IsTruncated>", "", 1, "", true},
		{"bounded XML before decoding", one + "<Unexpected>" + strings.Repeat("x", 96<<10) + "</Unexpected>", "<IsTruncated>false</IsTruncated>", "", 1, "", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := wireInventoryStore(t, inventoryDocument(tc.content, tc.tail), nil)
			page, err := s.List(t.Context(), tc.token, tc.limit)
			if (err != nil) != tc.wantError {
				t.Fatalf("page=%+v error=%v wantError=%t", page, err, tc.wantError)
			}
			if !tc.wantError && page.Next != tc.next {
				t.Fatalf("the next page's token is %q, want it as the store gave it, %q", page.Next, tc.next)
			}
		})
	}
	// An object that is not nerve's is named, for whoever has to take it away:
	// by its key after the prefix, which is configuration and stays out of the
	// log; in quotes, and cut short. A folder made in the S3 console is an
	// object of its name and a slash, the prefix's own one too.
	for _, tc := range []struct{ name, key, want string }{
		{"folder", "test/backup/", `invalid S3 inventory entry "backup/" under the prefix`},
		{"the prefix's own folder", "test/", `invalid S3 inventory entry "" under the prefix`},
		{"inside an object", a + "/data", fmt.Sprintf("invalid S3 inventory entry %q under the prefix", strings.TrimPrefix(a, "test/")+"/data")},
		{"long name", "test/" + strings.Repeat("x", 1000), `invalid S3 inventory entry "` + strings.Repeat("x", 100) + `" under the prefix`},
		{"another prefix", "neighbor/backup/", "invalid S3 inventory page or cursor"},
	} {
		t.Run("names "+tc.name, func(t *testing.T) {
			s := wireInventoryStore(t, inventoryDocument(inventoryEntry(tc.key), "<IsTruncated>false</IsTruncated>"), nil)
			if page, err := s.List(t.Context(), "", 1); err == nil || err.Error() != tc.want || len(page.Objects) != 0 {
				t.Fatalf("page=%+v error=%v; want %s", page, err, tc.want)
			}
		})
	}
	for _, tc := range []struct {
		limit int
		token string
	}{{0, ""}, {1001, ""}, {1, strings.Repeat("x", 8193)}} {
		t.Run(fmt.Sprintf("invalid-input-%d-%d", tc.limit, len(tc.token)), func(t *testing.T) {
			var calls atomic.Int32
			s := wireInventoryStore(t, inventoryDocument("", "<IsTruncated>false</IsTruncated>"), &calls)
			if _, err := s.List(t.Context(), tc.token, tc.limit); err == nil || calls.Load() != 0 {
				t.Fatalf("bad inventory input reached provider: %v calls%d", err, calls.Load())
			}
		})
	}
}
