package httpadapter

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"sync"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/gate"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

const uploadResponseGrace = 5 * time.Second

// readSlotWait is how long a read waits for a slot before it is refused. An
// image is read in milliseconds, so the images of a page, which all come at
// once, get their turn long before that; a read that does not is behind slow
// downloads, and is better refused than left hanging. The server's global read
// and write timeouts go on while it waits: this is far below the shipped ones.
const readSlotWait = 5 * time.Second

// slots bound how many transfers of a kind run at once.
type slots struct {
	kind string // "upload" or "read", for the log
	gate *gate.Keyed[struct{}]
}

// claim takes one of s for r and returns its release. When it gets none it
// answers r itself: 503 server_busy, whose cause goes with it for the log
// (httpserver.APIErrors.Write), or 499 when r's client went away while it
// waited.
func (t *Transfer) claim(w http.ResponseWriter, r *http.Request, s slots) (func(), bool) {
	release, err := s.gate.Enter(r.Context(), struct{}{})
	if err == nil {
		return release, true
	}
	if errors.Is(err, gate.ErrFull) || errors.Is(err, gate.ErrTimeout) {
		err = fmt.Errorf("%w (the %s slots: %w)", shared.ServerBusy(time.Second), s.kind, err)
	}
	t.failed(w, r, err)
	return nil, false
}

// transferBudget uses the real monotonic runtime clock: socket deadlines cannot
// follow the application business clock or a clock used to test signed expiry.
type transferBudget struct {
	ctx                 context.Context
	cancel              context.CancelFunc
	controller          *http.ResponseController
	end                 time.Time
	idle                time.Duration
	upload              bool
	mu                  sync.Mutex // A progress refresh must not undo a concurrent cancellation.
	lastRead, lastWrite time.Time
	stop                func() bool
	interrupted         chan struct{}
}

func (t *Transfer) begin(w http.ResponseWriter, r *http.Request, size int64, upload bool) (*transferBudget, error) {
	duration, err := t.deps.Files.TransferBudget(size)
	if err != nil {
		return nil, err
	}
	now := time.Now()
	end := now.Add(duration)
	ctx, cancel := context.WithDeadline(r.Context(), end)
	b := &transferBudget{ctx: ctx, cancel: cancel, controller: http.NewResponseController(w), end: end, idle: t.deps.Files.TransferIdleTimeout, upload: upload, lastRead: now, lastWrite: now, interrupted: make(chan struct{})}
	if err := b.refresh(true); err != nil {
		cancel()
		return nil, err
	}
	if err := b.refresh(false); err != nil {
		cancel()
		return nil, err
	}
	b.stop = context.AfterFunc(ctx, func() {
		defer close(b.interrupted)
		b.mu.Lock()
		defer b.mu.Unlock()
		now := time.Now()
		_ = b.controller.SetReadDeadline(now)
		writeEnd := now
		if b.upload {
			writeEnd = earlier(b.end.Add(uploadResponseGrace), now.Add(uploadResponseGrace))
		}
		_ = b.controller.SetWriteDeadline(writeEnd)
	})
	return b, nil
}

func earlier(a, b time.Time) time.Time {
	if a.Before(b) {
		return a
	}
	return b
}

func (b *transferBudget) refresh(read bool) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	if err := b.ctx.Err(); err != nil {
		return err
	}
	if read {
		if !b.upload {
			// net/http reads in the background to detect a disconnected GET
			// client. No new request bytes are expected during a healthy download.
			return b.controller.SetReadDeadline(b.end)
		}
		return b.controller.SetReadDeadline(earlier(b.end, b.lastRead.Add(b.idle)))
	}
	if b.upload {
		return b.controller.SetWriteDeadline(b.end.Add(uploadResponseGrace))
	}
	return b.controller.SetWriteDeadline(earlier(b.end, b.lastWrite.Add(b.idle)))
}

func (b *transferBudget) progress(read bool) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if read {
		b.lastRead = time.Now()
	} else {
		b.lastWrite = time.Now()
	}
}

func (b *transferBudget) close() {
	// On success, stop the hook before canceling: a late callback must not
	// expire the connection while net/http flushes the final response headers.
	if !b.stop() {
		<-b.interrupted
	}
	b.cancel()
}

type budgetReader struct {
	reader io.Reader
	budget *transferBudget
}

func (r budgetReader) Read(p []byte) (int, error) {
	r.budget.mu.Lock()
	expectedEnd := earlier(r.budget.end, r.budget.lastRead.Add(r.budget.idle))
	r.budget.mu.Unlock()
	if err := r.budget.refresh(true); err != nil {
		return 0, err
	}
	n, err := r.reader.Read(p)
	if n > 0 {
		r.budget.progress(true)
	}
	if err != nil && err != io.EOF {
		// net/http cancels its context when a socket read times out. Preserve a
		// deadline that actually elapsed; only an earlier cancellation caused
		// by our interrupt hook should replace that socket error.
		var timeout net.Error
		if canceled := r.budget.ctx.Err(); canceled != nil && errors.As(err, &timeout) && timeout.Timeout() && time.Now().Before(expectedEnd) {
			return n, canceled
		}
		return n, err
	}
	if canceled := r.budget.ctx.Err(); canceled != nil {
		return n, canceled
	}
	return n, err
}

type budgetWriter struct {
	http.ResponseWriter
	budget *transferBudget
}

func (w *budgetWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

func (w *budgetWriter) WriteHeader(status int) {
	if err := w.budget.refresh(false); err != nil {
		panic(http.ErrAbortHandler)
	}
	w.ResponseWriter.WriteHeader(status)
}

func (w *budgetWriter) Write(p []byte) (int, error) {
	if err := w.budget.refresh(false); err != nil {
		return 0, err
	}
	n, err := w.ResponseWriter.Write(p)
	if n > 0 {
		w.budget.progress(false)
	}
	return n, err
}
