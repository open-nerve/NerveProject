package httpadapter

import (
	"bufio"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

func TestLocalTransferDeadlines(t *testing.T) {
	t.Run("progress extends both inherited socket deadlines", func(t *testing.T) {
		w := newBudgetWorld(t, budgetTestFiles(), 200*time.Millisecond, 200*time.Millisecond)
		g, signed := w.grant(t, 512<<10)
		conn := w.beginUpload(t, signed, g.Size)
		chunk := strings.Repeat("a", 64<<10)
		ticker := time.NewTicker(100 * time.Millisecond)
		defer ticker.Stop()
		start := time.Now()
		for range 8 {
			<-ticker.C
			if _, err := io.WriteString(conn, chunk); err != nil {
				t.Fatal(err)
			}
		}
		response, body := wireResponse(t, conn)
		if response.StatusCode != 204 || len(body) != 0 || time.Since(start) < 600*time.Millisecond {
			t.Fatalf("progress response = %d %q after %s", response.StatusCode, body, time.Since(start))
		}
		if response.Header.Get(httpserver.HeaderRequestID) == "" || response.Header.Get("X-Content-Type-Options") != "nosniff" {
			t.Fatalf("platform headers = %v", response.Header)
		}
		info, err := w.store.Inspect(t.Context(), g.Key)
		if err != nil || info.Size != g.Size {
			t.Fatalf("completed object = %+v, %v", info, err)
		}
		w.nextUploadWorks(t)
	})
	t.Run("idle read ends the socket and releases the slot", func(t *testing.T) {
		files := budgetTestFiles()
		files.TransferIdleTimeout = 200 * time.Millisecond
		w := newBudgetWorld(t, files, 5*time.Second, 5*time.Second)
		g, signed := w.grant(t, 1024)
		conn := w.beginUpload(t, signed, g.Size)
		if _, err := conn.Write([]byte("a")); err != nil {
			t.Fatal(err)
		}
		select {
		case <-w.finished:
		case <-time.After(time.Second):
			t.Fatal("idle upload retained its socket")
		}
		response, _ := wireResponse(t, conn)
		if response.StatusCode != 408 {
			t.Fatalf("idle status = %d", response.StatusCode)
		}
		if _, err := w.store.Inspect(t.Context(), g.Key); err != domain.ErrObjectNotFound {
			t.Fatalf("idle upload published: %v", err)
		}
		w.nextUploadWorks(t)
	})
	t.Run("progress cannot extend the total budget", func(t *testing.T) {
		files := budgetTestFiles()
		files.TransferGrace = 50 * time.Millisecond
		files.MaxTransferDuration = 1050 * time.Millisecond
		w := newBudgetWorld(t, files, 5*time.Second, 5*time.Second)
		g, signed := w.grant(t, 1024)
		conn := w.beginUpload(t, signed, g.Size)
		stop, writerDone := make(chan struct{}), make(chan struct{})
		go func() {
			defer close(writerDone)
			ticker := time.NewTicker(100 * time.Millisecond)
			defer ticker.Stop()
			for {
				select {
				case <-stop:
					return
				case <-ticker.C:
					if _, err := conn.Write([]byte("a")); err != nil {
						return
					}
				}
			}
		}()
		defer func() { close(stop); <-writerDone }()
		select {
		case <-w.finished:
		case <-time.After(2 * time.Second):
			t.Fatal("progress bypassed the total transfer budget")
		}
		response, _ := wireResponse(t, conn)
		if response.StatusCode != 408 {
			t.Fatalf("total status = %d", response.StatusCode)
		}
		w.nextUploadWorks(t)
	})
	t.Run("parent cancellation interrupts a blocked body", func(t *testing.T) {
		files := budgetTestFiles()
		files.TransferIdleTimeout = 2 * time.Second
		w := newBudgetWorld(t, files, 5*time.Second, 5*time.Second)
		g, signed := w.grant(t, 1024)
		conn := w.beginUpload(t, signed, g.Size)
		(<-w.cancellations)()
		select {
		case <-w.finished:
		case <-time.After(time.Second):
			t.Fatal("cancellation left the body read blocked")
		}
		response, _ := wireResponse(t, conn)
		if response.StatusCode != 499 {
			t.Fatalf("cancel status = %d", response.StatusCode)
		}
		w.nextUploadWorks(t)
	})
	for how, leave := range map[string]func(*net.TCPConn) error{
		"resets its connection": func(c *net.TCPConn) error { return errors.Join(c.SetLinger(0), c.Close()) },
		"ends its half":         (*net.TCPConn).CloseWrite,
	} {
		t.Run("a client that "+how+" halfway has gone away, nothing failed", func(t *testing.T) {
			w := newBudgetWorld(t, budgetTestFiles(), 5*time.Second, 5*time.Second)
			g, signed := w.grant(t, 1024)
			conn := w.beginUpload(t, signed, g.Size)
			if _, err := conn.Write([]byte("half")); err != nil {
				t.Fatal(err)
			}
			if err := leave(conn); err != nil {
				t.Fatal(err)
			}
			select {
			case <-w.finished:
			case <-time.After(5 * time.Second):
				t.Fatal("the upload goes on without its client")
			}
			if logs := w.logs.String(); strings.Contains(logs, "level=ERROR") || strings.Contains(logs, "level=WARN") {
				t.Errorf("logged as a failure:\n%s", logs)
			}
			w.nextUploadWorks(t)
		})
	}
	t.Run("busy and all early exits release their slots", func(t *testing.T) {
		w := newBudgetWorld(t, budgetTestFiles(), 5*time.Second, 5*time.Second)
		g, first := w.grant(t, 3)
		conn := w.beginUpload(t, first, g.Size)
		_, second := w.grant(t, 3)
		if status := w.put(t, second, "new", false); status != 503 {
			t.Fatalf("busy = %d", status)
		}
		if _, err := conn.Write([]byte("old")); err != nil {
			t.Fatal(err)
		}
		if response, _ := wireResponse(t, conn); response.StatusCode != 204 {
			t.Fatalf("first upload = %d", response.StatusCode)
		}
		if status := w.put(t, first, "old", false); status != 409 {
			t.Fatalf("conflict = %d", status)
		}
		if status := w.put(t, second, "new", true); status != 500 {
			t.Fatalf("unsupported controller = %d", status)
		}
		if _, err := w.store.Inspect(t.Context(), transferKeyFromRequest(t, second)); err != domain.ErrObjectNotFound {
			t.Fatalf("unsupported transfer published: %v", err)
		}
		tmp := filepath.Join(w.root, "tmp")
		if err := os.Remove(tmp); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(tmp, []byte("cannot create temporary directory"), 0600); err != nil {
			t.Fatal(err)
		}
		if status := w.put(t, second, "new", false); status != 500 || !strings.Contains(w.logs.String(), `level=ERROR msg="API handler failed"`) {
			t.Fatalf("storage failure = %d, logged:\n%s", status, w.logs)
		}
		if err := os.Remove(tmp); err != nil {
			t.Fatal(err)
		}
		if err := os.Mkdir(tmp, 0700); err != nil {
			t.Fatal(err)
		}
		if status := w.put(t, second, "new", false); status != 204 {
			t.Fatalf("retry after faults = %d", status)
		}
		w.emptyTemporaryDirectory(t)
	})
	t.Run("stalled download ends its write and releases the slot", func(t *testing.T) {
		files := budgetTestFiles()
		files.TransferIdleTimeout = 200 * time.Millisecond
		w := newBudgetWorld(t, files, 5*time.Second, 5*time.Second)
		data := strings.Repeat("a", 8<<20)
		response, err := http.ReadResponse(bufio.NewReader(w.sendRead(t, w.publish(t, data))), nil)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = response.Body.Close() }()
		if response.StatusCode != 200 || response.ContentLength != int64(len(data)) {
			t.Fatalf("download did not start: %d, length %d", response.StatusCode, response.ContentLength)
		}
		// Do not drain the receive buffer. The real TCP write must time out well
		// before the five-second global deadline and the three-second total.
		stalled := time.NewTimer(1500 * time.Millisecond)
		defer stalled.Stop()
		select {
		case <-w.finished:
		case <-stalled.C:
			t.Fatal("stalled client retained the write/socket")
		}
		// Handler completion proves its defers ran; independently observe the
		// accepted socket's actual Close before draining its bounded tail.
		accepted := <-w.accepted
		select {
		case err := <-accepted.closed:
			if err != nil {
				t.Fatalf("stalled socket close = %v", err)
			}
		case <-stalled.C:
			t.Fatal("stalled handler ended without closing its socket")
		}
		partial, err := io.ReadAll(response.Body)
		if !errors.Is(err, io.ErrUnexpectedEOF) || len(partial) >= len(data) || string(partial) != data[:len(partial)] {
			t.Fatalf("stalled response was not truncated: %d bytes, %v", len(partial), err)
		}
		w.nextReadWorks(t)
	})
	t.Run("active download is not canceled by an idle request side", func(t *testing.T) {
		w := newBudgetWorld(t, budgetTestFiles(), 200*time.Millisecond, 200*time.Millisecond)
		data := strings.Repeat("a", 8<<20)
		response, err := http.ReadResponse(bufio.NewReader(w.sendRead(t, w.publish(t, data))), nil)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = response.Body.Close() }()
		if response.StatusCode != 200 {
			t.Fatalf("download status = %d", response.StatusCode)
		}
		ticker := time.NewTicker(50 * time.Millisecond)
		defer ticker.Stop()
		chunk := make([]byte, 256<<10)
		for range 32 {
			<-ticker.C
			n, err := io.ReadFull(response.Body, chunk)
			if err != nil || n != len(chunk) || string(chunk) != data[:len(chunk)] {
				t.Fatalf("active download interrupted: %d bytes, %v", n, err)
			}
		}
		if n, err := response.Body.Read(chunk[:1]); n != 0 || err != io.EOF {
			t.Fatalf("download end = %d, %v", n, err)
		}
		// Content-Length EOF arrives as soon as the handler's last Write reaches
		// the socket, which can precede its deferred release of the only slot.
		select {
		case <-w.finished:
		case <-time.After(time.Second):
			t.Fatal("completed download retained its transfer slot")
		}
		w.nextReadWorks(t)
	})
}
