package httpadapter

import (
	"bufio"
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

// pendingReader keeps a read in its slot until release is closed, and then
// finds no object.
type pendingReader struct{ release chan struct{} }

func (r pendingReader) OpenTransfer(context.Context, domain.ObjectKey) (domain.ObjectInfo, io.ReadSeekCloser, error) {
	<-r.release
	return domain.ObjectInfo{}, nil, domain.ErrObjectNotFound
}

// A read, GET or HEAD, waits for a slot 5 s and no longer: then it is 503
// server_busy, and takes none that comes free afterwards.
func TestAReadIsRefusedWithoutASlotInTime(t *testing.T) {
	root := t.TempDir()
	synctest.Test(t, func(t *testing.T) {
		s, err := local.New(local.Config{Root: root, SizeLimit: 1 << 20}, local.Deps{UploadMAC: storagetest.MAC("slots-upload"), ReadMAC: storagetest.MAC("slots-read"), RuntimeNow: time.Now})
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = s.Close() }()
		release, logger := make(chan struct{}), slog.New(slog.DiscardHandler)
		transfer, err := NewTransfer(Deps{UploadVerifier: s, ReadVerifier: s, Uploader: s, Reader: pendingReader{release}, Files: budgetTestFiles(), RuntimeNow: time.Now, Errors: httpserver.NewAPIErrors(logger)})
		if err != nil {
			t.Fatal(err)
		}
		router := httpserver.NewRouter(logger)
		transfer.Register(router, unlimited, unlimited)
		read := func(method string) *httptest.ResponseRecorder {
			signed, err := s.SignRead(t.Context(), domain.ReadGrant{Key: transferKey(t, 'o'), Method: method, Name: "image.png", ContentType: "image/png", Inline: true, ExpiresAt: time.Now().Add(time.Minute)})
			if err != nil {
				t.Error(err)
			}
			response := httptest.NewRecorder()
			router.ServeHTTP(response, httptest.NewRequest(method, signed.URL, nil))
			return response
		}

		holding := make(chan int)
		go func() { holding <- read("GET").Code }()
		synctest.Wait() // it has the only slot
		for _, method := range []string{"GET", "HEAD"} {
			start := time.Now()
			refused := read(method)
			if waited := time.Since(start); refused.Code != 503 || waited != 5*time.Second || refused.Header().Get("Retry-After") != "1" || refused.Header().Get("Cache-Control") != "no-store" || !strings.Contains(refused.Body.String(), `"code":"server_busy"`) {
				t.Errorf("%s without a slot = %d %s %v after %s; want 503 server_busy, Retry-After 1, after 5s", method, refused.Code, refused.Body, refused.Header(), waited)
			}
		}
		close(release)
		if code := <-holding; code != 404 {
			t.Errorf("the read with the slot = %d, want its own answer 404", code)
		}
		if after := read("GET"); after.Code != 404 {
			t.Errorf("a read once the slot is free = %d, want 404: the refused ones took none", after.Code)
		}
	})
}
