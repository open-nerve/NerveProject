package httpadapter

import (
	"bufio"
	"bytes"
	"context"
	"fmt"
	"io"
	"log/slog"
	"net"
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
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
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

// slotWorld is a server's transfers under a clock of the test's own. Each goes
// on, in the slots it has, until the test ends it.
type slotWorld struct {
	store  *local.Store
	router http.Handler
	logs   bytes.Buffer
	sent   []*sent
}

// sent is a transfer that a client has sent.
type sent struct {
	storing bool          // it has got as far as the storage, and so has its slots
	stored  chan struct{} // closed when the storage is done with it
	leave   func()        // its client goes away
	done    chan struct{} // closed when it is answered
	answer  *httptest.ResponseRecorder
	after   time.Duration
}

type sentKey struct{}

// slowStorage takes until the test says so. Then an upload is stored, and a
// read finds no object.
type slowStorage struct{}

func (slowStorage) Put(ctx context.Context, _ domain.UploadGrant, _ io.Reader) error {
	s := ctx.Value(sentKey{}).(*sent)
	s.storing = true
	<-s.stored
	return nil
}

func (slowStorage) OpenTransfer(ctx context.Context, _ domain.ObjectKey) (domain.ObjectInfo, io.ReadSeekCloser, error) {
	s := ctx.Value(sentKey{}).(*sent)
	s.storing = true
	<-s.stored
	return domain.ObjectInfo{}, nil, domain.ErrObjectNotFound
}

// deadlineRecorder takes the deadlines that an upload sets on its connection.
type deadlineRecorder struct{ *httptest.ResponseRecorder }

func (deadlineRecorder) SetReadDeadline(time.Time) error  { return nil }
func (deadlineRecorder) SetWriteDeadline(time.Time) error { return nil }

// inSlotWorld runs test in a slotWorld with so many slots of each kind.
func inSlotWorld(t *testing.T, slots int, test func(t *testing.T, w *slotWorld)) {
	t.Helper()
	root := t.TempDir()
	synctest.Test(t, func(t *testing.T) {
		store, err := local.New(local.Config{Root: root, SizeLimit: 1 << 20}, local.Deps{UploadMAC: storagetest.MAC("slots-upload"), ReadMAC: storagetest.MAC("slots-read"), RuntimeNow: time.Now})
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = store.Close() }()
		w := &slotWorld{store: store}
		logger := slog.New(slog.NewTextHandler(&w.logs, nil))
		files := budgetTestFiles()
		files.MaxConcurrentUploads, files.MaxConcurrentReads = slots, slots
		transfer, err := NewTransfer(Deps{UploadVerifier: store, ReadVerifier: store, Uploader: slowStorage{}, Reader: slowStorage{}, Files: files, RuntimeNow: time.Now, Errors: httpserver.NewAPIErrors(logger)})
		if err != nil {
			t.Fatal(err)
		}
		// The platform's middleware tells the clients apart. The limit is one that none of them reaches.
		limit := ratelimit.New(time.Now).Bucket("test", ratelimit.Rate{PerMinute: 100000, Burst: 1000})
		api, err := httpserver.NewAPI(httpserver.APIConfig{Logger: logger, Authenticator: businessAuth{}, IPv6PrefixLen: 64, Anonymous: limit, Authenticated: limit, AuthFailure: limit})
		if err != nil {
			t.Fatal(err)
		}
		router := httpserver.NewRouter(logger)
		clients := api.TransferMiddleware("test", limit)
		transfer.Register(router, clients, clients)
		w.router = router
		defer func() {
			for _, s := range w.sent {
				s.end()
			}
		}()
		test(t, w)
	})
}

// send sends a transfer from the client's address and returns once it is in
// the storage, waits for a slot or is answered.
func (w *slotWorld) send(t *testing.T, method, client string) *sent {
	t.Helper()
	var signed domain.SignedRequest
	var body io.Reader
	var err error
	if end := time.Now().Add(time.Minute); method == "PUT" {
		body = strings.NewReader("new")
		signed, err = w.store.SignUpload(t.Context(), domain.UploadGrant{Key: transferKey(t, 'u'), Size: 3, ContentType: "image/png", ExpiresAt: end})
	} else {
		signed, err = w.store.SignRead(t.Context(), domain.ReadGrant{Key: transferKey(t, 'o'), Method: method, Name: "image.png", ContentType: "image/png", Inline: true, ExpiresAt: end})
	}
	if err != nil {
		t.Fatal(err)
	}
	s := &sent{stored: make(chan struct{}), done: make(chan struct{}), answer: httptest.NewRecorder()}
	ctx, cancel := context.WithCancel(context.WithValue(t.Context(), sentKey{}, s))
	s.leave = cancel
	request, start := httptest.NewRequestWithContext(ctx, method, signed.URL, body), time.Now()
	request.RemoteAddr = net.JoinHostPort(client, "1234")
	request.Header.Set("Content-Type", "image/png")
	go func() {
		defer cancel()
		w.router.ServeHTTP(deadlineRecorder{s.answer}, request)
		s.after = time.Since(start)
		close(s.done)
	}()
	w.sent = append(w.sent, s)
	synctest.Wait()
	return s
}

// end has the storage be done with the transfer, if it was not, and returns
// once all that comes of it has happened.
func (s *sent) end() {
	select {
	case <-s.stored:
	default:
		close(s.stored)
	}
	synctest.Wait()
}

// wait returns once the transfer is answered.
func (s *sent) wait(t *testing.T) {
	t.Helper()
	select {
	case <-s.done:
	case <-time.After(time.Minute):
		t.Fatal("a transfer is not answered within a minute")
	}
}

func (s *sent) answered() bool {
	select {
	case <-s.done:
		return true
	default:
		return false
	}
}

// has reports whether the transfer has its slots.
func (s *sent) has() bool { return s.storing && !s.answered() }

// having is how many transfers have their slots.
func (w *slotWorld) having() (n int) {
	for _, s := range w.sent {
		if s.has() {
			n++
		}
	}
	return n
}

const ann, ben, cem = "192.0.2.1", "192.0.2.2", "192.0.2.3"

// A client has at most half of the slots of a kind, or the only one, whatever
// it sends. So the next client finds some free at once, until all are taken.
func TestAClientLeavesSlotsToOthers(t *testing.T) {
	for _, tt := range []struct{ slots, share int }{{1, 1}, {2, 1}, {3, 1}, {5, 2}, {16, 8}, {64, 32}} {
		for _, method := range []string{"PUT", "GET", "HEAD"} {
			t.Run(fmt.Sprintf("%s, %d slots", method, tt.slots), func(t *testing.T) {
				inSlotWorld(t, tt.slots, func(t *testing.T, w *slotWorld) {
					for clients, want := 1, 0; want < tt.slots; clients++ {
						for range tt.slots + 1 {
							w.send(t, method, fmt.Sprintf("192.0.2.%d", clients))
						}
						want = min(clients*tt.share, tt.slots)
						if got := w.having(); got != want {
							t.Fatalf("%d clients that want all slots have %d of %d, want %d", clients, got, tt.slots, want)
						}
					}
				})
			})
		}
	}
}

// A client's reads beyond its share wait in line, without a slot meanwhile.
// Each gets its turn as one of the same client's ends, and not as another's
// does.
func TestReadsBeyondAClientsShareTakeTurns(t *testing.T) {
	inSlotWorld(t, 4, func(t *testing.T, w *slotWorld) {
		var anns []*sent
		for range 4 {
			anns = append(anns, w.send(t, "GET", ann))
		}
		bens := []*sent{w.send(t, "GET", ben), w.send(t, "HEAD", ben)}
		turn := func(after string, want ...bool) {
			t.Helper()
			for n, s := range anns {
				if s.has() != want[n] {
					t.Errorf("%s, read %d of the first client has a slot: %v, want %v", after, n+1, s.has(), want[n])
				}
			}
		}
		if !bens[0].has() || !bens[1].has() {
			t.Error("another client waits for the slots that are free")
		}
		turn("at first", true, true, false, false)
		bens[0].end()
		turn("after another's has ended", true, true, false, false)
		anns[1].end()
		turn("after one has ended", true, false, true, false)
		time.Sleep(readSlotWait - 1)
		anns[0].end()
		turn("after two have ended", false, false, true, true)
		for n, s := range anns {
			s.end()
			if s.answer.Code != 404 {
				t.Errorf("read %d of the first client = %d, want its own answer 404", n+1, s.answer.Code)
			}
		}
	})
}

// A read waits 5 s at most, for its client's share and for a slot of all
// together. Refused, it leaves the share that it had got to the next.
func TestAReadWaitsForBothInOneTime(t *testing.T) {
	inSlotWorld(t, 2, func(t *testing.T, w *slotWorld) {
		first, other := w.send(t, "GET", ann), w.send(t, "GET", ben)
		inLine, second := w.send(t, "GET", cem), w.send(t, "GET", ann)
		time.Sleep(3 * time.Second)
		first.end()
		if !inLine.has() || second.has() {
			t.Fatalf("after 3 s, the slot goes to the one in line for it: %v, to the one that had to wait for its share: %v", inLine.has(), second.has())
		}
		second.wait(t)
		if second.answer.Code != 503 || second.after != readSlotWait || !strings.Contains(w.logs.String(), "(the read slots: gate: waited too long)") {
			t.Errorf("a read that waited 3 s for its share = %d after %s, want 503 after %s in all; logged\n%s", second.answer.Code, second.after, readSlotWait, w.logs.String())
		}
		other.end()
		if third := w.send(t, "GET", ann); !third.has() {
			t.Error("the read that was refused keeps its client's share")
		}
	})
}

// A client that goes away while its read is in line for a slot of all leaves
// its share to its next read.
func TestAReadWhoseClientGoesAwayLeavesItsShare(t *testing.T) {
	inSlotWorld(t, 2, func(t *testing.T, w *slotWorld) {
		holder, _ := w.send(t, "GET", ann), w.send(t, "GET", ben)
		quitter, next := w.send(t, "GET", cem), w.send(t, "GET", cem)
		quitter.leave()
		quitter.wait(t)
		if quitter.after != 0 || quitter.storing {
			t.Errorf("a read whose client went away at once is done after %s, with a slot: %v", quitter.after, quitter.storing)
		}
		holder.end()
		if !next.has() {
			t.Error("the next read of the same client gets no slot")
		}
	})
}

// Clients are counted as the rate limits count them: an IPv6 network is one.
func TestSlotsKnowAClientAsTheRateLimitsDo(t *testing.T) {
	inSlotWorld(t, 4, func(t *testing.T, w *slotWorld) {
		for _, tt := range []struct {
			client string
			has    bool
		}{{"2001:db8::1", true}, {"2001:db8::2", true}, {"2001:db8::3", false}, {"2001:db8:0:1::1", true}} {
			if s := w.send(t, "PUT", tt.client); s.has() != tt.has {
				t.Errorf("an upload from %s has a slot: %v, want %v", tt.client, s.has(), tt.has)
			}
		}
	})
}

// A transfer without a slot is 503 server_busy: an upload at once, a read, GET
// or HEAD, when it has waited 5 s for one and no longer. It takes none that
// comes free afterwards. One line of the log says which slots these are, its
// client's or all, and why it got none; the answer does not.
func TestATransferIsRefusedWithoutASlot(t *testing.T) {
	share, all := []string{ann}, []string{ann, ben}
	for _, tt := range []struct {
		name, method string
		holders      []string // whose transfers have slots, of two
		client       string   // whose finds none
		after        time.Duration
		cause        string
	}{
		{"upload, the client's share is taken", "PUT", share, ann, 0, "this client's upload slots: gate: the queue is full"},
		{"upload, all are taken", "PUT", all, cem, 0, "the upload slots: gate: the queue is full"},
		{"read, the client's share is taken", "GET", share, ann, 5 * time.Second, "this client's read slots: gate: waited too long"},
		{"read, all are taken", "GET", all, cem, 5 * time.Second, "the read slots: gate: waited too long"},
		{"HEAD, the client's share is taken", "HEAD", share, ann, 5 * time.Second, "this client's read slots: gate: waited too long"},
		{"HEAD, all are taken", "HEAD", all, cem, 5 * time.Second, "the read slots: gate: waited too long"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			inSlotWorld(t, 2, func(t *testing.T, w *slotWorld) {
				var holders []*sent
				for _, client := range tt.holders {
					holders = append(holders, w.send(t, tt.method, client))
				}
				refused := w.send(t, tt.method, tt.client)
				refused.wait(t)
				if header := refused.answer.Header(); refused.answer.Code != 503 || refused.after != tt.after || header.Get("Retry-After") != "1" || header.Get("Cache-Control") != "no-store" || !strings.Contains(refused.answer.Body.String(), `"code":"server_busy"`) {
					t.Errorf("without a slot = %d %s %v after %s; want 503 server_busy, Retry-After 1, after %s", refused.answer.Code, refused.answer.Body, header, refused.after, tt.after)
				}
				if log := w.logs.String(); strings.Count(log, "\n") != 1 || !strings.Contains(log, `level=WARN msg="API request not served"`) || !strings.Contains(log, "("+tt.cause+")") || strings.Contains(refused.answer.Body.String(), "slots") {
					t.Errorf("without a slot it is answered %s and logged\n%swant one line of it with %q, and nothing of that in the answer", refused.answer.Body, log, tt.cause)
				}
				want := map[string]int{"PUT": 204, "GET": 404, "HEAD": 404}[tt.method]
				for _, holder := range holders {
					if holder.end(); holder.answer.Code != want {
						t.Errorf("one with a slot = %d, want its own answer %d", holder.answer.Code, want)
					}
				}
				if again := w.send(t, tt.method, tt.client); !again.has() {
					t.Error("the client gets no slot once they are free: the one that was refused took it")
				}
			})
		})
	}
}
