package httpadapter

import (
	"bufio"
	"bytes"
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/local"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/storagetest"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

// A read that finds every slot taken waits until one comes free. One whose
// client goes away meanwhile stops waiting there and then, without a slot: the
// next one gets it.
func TestAReadWaitsForASlotAsLongAsItsClient(t *testing.T) {
	files := transferTestFiles()
	files.MaxConcurrentReads = 1
	w := newBudgetWorld(t, files, 5*time.Second, 5*time.Second)
	large, first, second := w.publish(t, strings.Repeat("a", 8<<20)), w.publish(t, "first"), w.publish(t, "second")

	// Its client takes the header and leaves the body: the download holds the slot.
	holder := w.sendRead(t, large)
	if response, err := http.ReadResponse(bufio.NewReader(holder), nil); err != nil || response.StatusCode != 200 {
		t.Fatalf("the first download = %+v, %v", response, err)
	}
	quitter, next := w.sendRead(t, first), w.sendRead(t, second)
	select {
	case path := <-w.finished:
		t.Fatalf("%s did not wait for the only slot", path)
	case <-time.After(200 * time.Millisecond):
	}

	if err := quitter.Close(); err != nil {
		t.Fatal(err)
	}
	select {
	case path := <-w.finished:
		if !strings.HasPrefix(first.URL, path+"?") {
			t.Fatalf("%s ended when the client of %s went away", path, first.URL)
		}
	case <-time.After(time.Second):
		t.Fatal("a read waits on after its client went away")
	}
	if err := holder.Close(); err != nil {
		t.Fatal(err)
	}
	if response, body := wireResponse(t, next); response.StatusCode != 200 || string(body) != "second" {
		t.Fatalf("the next read = %d %q, want 200 with the slot", response.StatusCode, body)
	}
}

// pending keeps a transfer in its slot until it is closed; then an upload is
// done, and a read finds no object.
type pending chan struct{}

func (p pending) Put(context.Context, domain.UploadGrant, io.Reader) error {
	<-p
	return nil
}

func (p pending) OpenTransfer(context.Context, domain.ObjectKey) (domain.ObjectInfo, io.ReadSeekCloser, error) {
	<-p
	return domain.ObjectInfo{}, nil, domain.ErrObjectNotFound
}

// deadlineRecorder takes the deadlines that an upload sets on its connection.
type deadlineRecorder struct{ *httptest.ResponseRecorder }

func (deadlineRecorder) SetReadDeadline(time.Time) error  { return nil }
func (deadlineRecorder) SetWriteDeadline(time.Time) error { return nil }

// A transfer that finds every slot of its kind taken is 503 server_busy: an
// upload at once, a read, GET or HEAD, when it has waited 5 s for one and no
// longer. It takes none that comes free afterwards. One line of the log says
// which slots these are and why it got none; the answer does not.
func TestATransferIsRefusedWithoutASlot(t *testing.T) {
	for _, tt := range []struct {
		name    string
		holds   string   // the method of the one that has the slot
		refused []string // and of those that want it meanwhile
		after   time.Duration
		cause   string
		ends    int // the answer to one that has the slot
	}{
		{"upload", "PUT", []string{"PUT"}, 0, "the upload slots: gate: the queue is full", 204},
		{"read", "GET", []string{"GET", "HEAD"}, 5 * time.Second, "the read slots: gate: waited too long", 404},
	} {
		t.Run(tt.name, func(t *testing.T) {
			root := t.TempDir()
			synctest.Test(t, func(t *testing.T) {
				s, err := local.New(local.Config{Root: root, SizeLimit: 1 << 20}, local.Deps{UploadMAC: storagetest.MAC("slots-upload"), ReadMAC: storagetest.MAC("slots-read"), RuntimeNow: time.Now})
				if err != nil {
					t.Fatal(err)
				}
				defer func() { _ = s.Close() }()
				var logs bytes.Buffer
				slot, logger := make(pending), slog.New(slog.NewTextHandler(&logs, nil))
				transfer, err := NewTransfer(Deps{UploadVerifier: s, ReadVerifier: s, Uploader: slot, Reader: slot, Files: budgetTestFiles(), RuntimeNow: time.Now, Errors: httpserver.NewAPIErrors(logger)})
				if err != nil {
					t.Fatal(err)
				}
				router := httpserver.NewRouter(logger)
				transfer.Register(router, unlimited, unlimited)
				send := func(method string) *httptest.ResponseRecorder {
					var signed domain.SignedRequest
					var body io.Reader
					var err error
					if end := time.Now().Add(time.Minute); method == "PUT" {
						body = strings.NewReader("new")
						signed, err = s.SignUpload(t.Context(), domain.UploadGrant{Key: transferKey(t, 'u'), Size: 3, ContentType: "image/png", ExpiresAt: end})
					} else {
						signed, err = s.SignRead(t.Context(), domain.ReadGrant{Key: transferKey(t, 'o'), Method: method, Name: "image.png", ContentType: "image/png", Inline: true, ExpiresAt: end})
					}
					if err != nil {
						t.Error(err)
					}
					request, response := httptest.NewRequest(method, signed.URL, body), httptest.NewRecorder()
					request.Header.Set("Content-Type", "image/png")
					router.ServeHTTP(deadlineRecorder{response}, request)
					return response
				}

				holding := make(chan int)
				go func() { holding <- send(tt.holds).Code }()
				synctest.Wait() // it has the only slot
				for _, method := range tt.refused {
					start := time.Now()
					refused := send(method)
					if waited := time.Since(start); refused.Code != 503 || waited != tt.after || refused.Header().Get("Retry-After") != "1" || refused.Header().Get("Cache-Control") != "no-store" || !strings.Contains(refused.Body.String(), `"code":"server_busy"`) {
						t.Errorf("%s without a slot = %d %s %v after %s; want 503 server_busy, Retry-After 1, after %s", method, refused.Code, refused.Body, refused.Header(), waited, tt.after)
					}
					if log := logs.String(); strings.Count(log, "\n") != 1 || !strings.Contains(log, `level=WARN msg="API request not served"`) || !strings.Contains(log, "("+tt.cause+")") || strings.Contains(refused.Body.String(), "slots") {
						t.Errorf("%s without a slot is answered %s and logged\n%swant one line of it with %q, and nothing of that in the answer", method, refused.Body, log, tt.cause)
					}
					logs.Reset()
				}
				close(slot)
				if code := <-holding; code != tt.ends {
					t.Errorf("the %s with the slot = %d, want its own answer %d", tt.holds, code, tt.ends)
				}
				if after := send(tt.holds); after.Code != tt.ends {
					t.Errorf("a %s once the slot is free = %d, want %d: the refused ones took none", tt.holds, after.Code, tt.ends)
				}
			})
		})
	}
}
