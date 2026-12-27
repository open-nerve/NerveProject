package httpadapter

import (
	"context"
	"errors"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

type failingTransferReader struct {
	TransferReader
	fail   atomic.Bool
	closed chan struct{}
}

// brokenStorage fails at every transfer with err.
type brokenStorage struct{ err error }

func (s brokenStorage) Put(context.Context, domain.UploadGrant, io.Reader) error { return s.err }

func (s brokenStorage) OpenTransfer(context.Context, domain.ObjectKey) (domain.ObjectInfo, io.ReadSeekCloser, error) {
	return domain.ObjectInfo{}, nil, s.err
}

// What the storage fails at is a 500, not a missing object nor an invalid
// upload, that does not say why. The log does, in the storage adapter's words;
// of an error that is not in them, which may hold a path, it has the type.
func TestAStorageFailureIsToldInTheLogAsTheAdapterTellsIt(t *testing.T) {
	for _, tt := range []struct {
		name, logged string
		err          error
	}{
		{"in the adapter's words", `error="local storage open file: permission denied"`, domain.StorageErrorf("local storage open file: %w", fs.ErrPermission)},
		{"not in them", `error="a storage failure of type *fs.PathError, not in its adapter's words"`, &fs.PathError{Op: "open", Path: "/srv/nerve/files", Err: fs.ErrPermission}},
		{"an end it did not expect", `error="a storage failure of type *errors.errorString, not in its adapter's words"`, io.ErrUnexpectedEOF},
	} {
		t.Run(tt.name, func(t *testing.T) {
			logs := &transferLogs{}
			w := newTransferWorld(t, func(d *Deps) {
				d.Reader, d.Uploader = brokenStorage{tt.err}, brokenStorage{tt.err}
				d.Errors = httpserver.NewAPIErrors(slog.New(slog.NewTextHandler(logs, nil)))
			})
			read, err := w.store.SignRead(t.Context(), domain.ReadGrant{Key: transferKey(t, 'o'), Method: "GET", Name: "file.txt", ContentType: "text/plain", ExpiresAt: w.now().Add(time.Minute)})
			if err != nil {
				t.Fatal(err)
			}
			upload, err := w.store.SignUpload(t.Context(), domain.UploadGrant{Key: transferKey(t, 'u'), Size: 3, ContentType: "text/plain", ExpiresAt: w.now().Add(time.Minute)})
			if err != nil {
				t.Fatal(err)
			}
			for _, sent := range []domain.SignedRequest{read, upload} {
				if sent.Method == "PUT" && errors.Is(tt.err, io.ErrUnexpectedEOF) {
					continue // an upload's own: its body ended early
				}
				before := len(logs.String())
				response, data := request(t, w, sent.Method, sent.URL, strings.NewReader("abc"), sent.Headers)
				if response.StatusCode != 500 || !strings.Contains(string(data), `"code":"internal_error"`) || strings.Contains(string(data), tt.err.Error()) ||
					response.Header.Get("Cache-Control") != "no-store" {
					t.Errorf("%s answers %d %s", sent.Method, response.StatusCode, data)
				}
				if line := logs.String()[before:]; !strings.Contains(line, `level=ERROR msg="API handler failed"`) || !strings.Contains(line, tt.logged) || strings.Contains(line, "/srv/nerve") {
					t.Errorf("%s logs\n%swant %s", sent.Method, line, tt.logged)
				}
			}
		})
	}
}

func (r *failingTransferReader) OpenTransfer(ctx context.Context, key domain.ObjectKey) (domain.ObjectInfo, io.ReadSeekCloser, error) {
	info, reader, err := r.TransferReader.OpenTransfer(ctx, key)
	if err != nil || !r.fail.Swap(false) {
		return info, reader, err
	}
	return info, &interruptedReader{ReadSeekCloser: reader, remaining: 8192, closed: r.closed}, nil
}

type interruptedReader struct {
	io.ReadSeekCloser
	remaining int
	closed    chan struct{}
}

func (r *interruptedReader) Read(p []byte) (int, error) {
	if r.remaining == 0 {
		return 0, io.ErrUnexpectedEOF
	}
	if len(p) > r.remaining {
		p = p[:r.remaining]
	}
	n, err := r.ReadSeekCloser.Read(p)
	r.remaining -= n
	return n, err
}

func (r *interruptedReader) Close() error {
	err := r.ReadSeekCloser.Close()
	close(r.closed)
	return err
}

func TestLocalHTTPReadFailureAbortsAndReleasesReader(t *testing.T) {
	failure := &failingTransferReader{closed: make(chan struct{})}
	w := newTransferWorld(t, func(d *Deps) { failure.TransferReader = d.Reader; d.Reader = failure })
	data := strings.Repeat("a", 32768)
	source := w.upload(t, data, "application/octet-stream")
	sealed, err := w.store.Seal(t.Context(), source.Key, transferKey(t, 'o'), source.ETag)
	if err != nil {
		t.Fatal(err)
	}
	signed, err := w.store.SignRead(t.Context(), domain.ReadGrant{Key: sealed.Key, Method: "GET", Name: "data.bin", ContentType: "application/octet-stream", ExpiresAt: w.now().Add(time.Minute)})
	if err != nil {
		t.Fatal(err)
	}
	failure.fail.Store(true)
	request, err := http.NewRequestWithContext(t.Context(), "GET", w.server.URL+signed.URL, nil)
	if err != nil {
		t.Fatal(err)
	}
	response, err := w.server.Client().Do(request)
	if err != nil {
		t.Fatal(err)
	}
	got, err := io.ReadAll(response.Body)
	_ = response.Body.Close()
	if !errors.Is(err, io.ErrUnexpectedEOF) || string(got) != data[:8192] {
		t.Fatalf("interrupted body = %d bytes, %v", len(got), err)
	}
	select {
	case <-failure.closed:
	case <-time.After(time.Second):
		t.Fatal("failed response retained its reader")
	}
	response, err = w.server.Client().Do(request.Clone(t.Context()))
	if err != nil {
		t.Fatal(err)
	}
	got, err = io.ReadAll(response.Body)
	_ = response.Body.Close()
	if err != nil || string(got) != data || response.StatusCode != 200 {
		t.Fatalf("read after failure = %d, %d bytes, %v", response.StatusCode, len(got), err)
	}
}
