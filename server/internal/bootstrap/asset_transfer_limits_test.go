package bootstrap

import (
	"context"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/local"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// shippedTransfers is the whole app on the transfer limits config.yaml ships,
// which testConfig raises and no other test reaches. Its clients are told
// apart behind the trusted proxy, so that the cases share no bucket. store is
// a second handle on its storage: what goes through it takes no unit and no slot.
type shippedTransfers struct {
	base  string
	store *local.Store
	logs  *lockedBuffer
}

func startShippedTransfers(t *testing.T) shippedTransfers {
	t.Helper()
	cfg := defaultAssetConfig(t, unreachableDB)
	cfg.Auth.JWT.PrivateKeyFile = writeFile(t, testKeyPEM)
	cfg.Server.TrustedProxies = []netip.Prefix{netip.MustParsePrefix("127.0.0.0/8")} // the test's own peer
	logs := &lockedBuffer{}
	base := startAppLogging(t, cfg, migrations.FS(), slog.New(slog.NewTextHandler(logs, nil)))
	return shippedTransfers{base: base, store: assetClientStore(t, cfg), logs: logs}
}

// image stores body as a published image and signs a read of it.
func (w shippedTransfers) image(t *testing.T, body string) domain.SignedRequest {
	t.Helper()
	staged := domain.UploadGrant{Key: assetKey(t, 'u'), Size: int64(len(body)), ContentType: "image/png", ExpiresAt: time.Now().Add(time.Minute)}
	if err := w.store.Put(t.Context(), staged, strings.NewReader(body)); err != nil {
		t.Fatal(err)
	}
	info, err := w.store.Inspect(t.Context(), staged.Key)
	if err != nil {
		t.Fatal(err)
	}
	sealed, err := w.store.Seal(t.Context(), staged.Key, assetKey(t, 'o'), info.ETag)
	if err != nil {
		t.Fatal(err)
	}
	signed, err := w.store.SignRead(t.Context(), domain.ReadGrant{Key: sealed.Key, Method: "GET", Name: "image.png", ContentType: "image/png", Inline: true, ExpiresAt: time.Now().Add(time.Minute)})
	if err != nil {
		t.Fatal(err)
	}
	return signed
}

// request is signed's request from the client at address ip.
func (w shippedTransfers) request(t *testing.T, ip string, signed domain.SignedRequest, body io.Reader) *http.Request {
	t.Helper()
	req, err := http.NewRequestWithContext(t.Context(), signed.Method, w.base+signed.URL, body)
	if err != nil {
		t.Fatal(err)
	}
	for name, value := range signed.Headers {
		req.Header.Set(name, value)
	}
	req.Header.Set("X-Forwarded-For", ip)
	return req
}

// upload is a new upload of size bytes, which body holds.
func (w shippedTransfers) upload(t *testing.T, ip string, body io.Reader, size int64) *http.Request {
	t.Helper()
	signed, err := w.store.SignUpload(t.Context(), domain.UploadGrant{Key: assetKey(t, 'u'), Size: size, ContentType: "text/plain", ExpiresAt: time.Now().Add(time.Minute)})
	if err != nil {
		t.Fatal(err)
	}
	req := w.request(t, ip, signed, body)
	req.ContentLength = size
	return req
}

// The images of one page come at once, from one address: under the shipped
// limits none of them is turned away.
func TestAPageOfImagesLoadsUnderTheDefaultLimits(t *testing.T) {
	w := startShippedTransfers(t)
	page := make([]*http.Request, 40)
	for n := range page {
		page[n] = w.request(t, "198.51.100.1", w.image(t, "image "+strconv.Itoa(n)), nil)
	}
	// A connection for each: one dialled and left unused would hold up the app's stop.
	browser := &http.Client{Timeout: 5 * time.Second, Transport: &http.Transport{DisableKeepAlives: true}}
	var loading sync.WaitGroup
	for n, image := range page {
		loading.Go(func() {
			if status := statusOf(browser, image); status != http.StatusOK {
				t.Errorf("image %d of %d = %d, want 200", n+1, len(page), status)
			}
		})
	}
	loading.Wait()
}

// files.upload_rate and files.read_rate are buckets of their own, wired with
// their shipped bursts: a client that used one up still has the other whole.
// The bucket is taken before the signature is looked at, so unsigned requests
// use it up. GET and HEAD, sent in turn, share the reads'. The log names the
// bucket that ran empty: by that name an operator knows which rate to raise.
func TestTheDefaultUploadAndReadRatesAreApart(t *testing.T) {
	w := startShippedTransfers(t)
	image := w.image(t, "image")
	for _, tt := range []struct {
		name, ip string
		bucket   string
		methods  []string
		burst    int
		interval time.Duration // a unit comes back every interval
		other    func(ip string) (*http.Request, int)
	}{
		{"uploads used up", "198.51.100.1", "file_upload", []string{"PUT"}, 20, time.Second, func(ip string) (*http.Request, int) {
			return w.request(t, ip, image, nil), http.StatusOK
		}},
		{"reads used up", "198.51.100.2", "file_read", []string{"GET", "HEAD"}, 200, 50 * time.Millisecond, func(ip string) (*http.Request, int) {
			return w.upload(t, ip, strings.NewReader("new"), 3), http.StatusNoContent
		}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			unsigned := "/static/local/" + string(assetKey(t, 'o'))
			start, admitted := time.Now(), 0
			for ; ; admitted++ {
				res, _ := send(t, w.request(t, tt.ip, domain.SignedRequest{Method: tt.methods[admitted%len(tt.methods)], URL: unsigned}, nil))
				if res.StatusCode == http.StatusTooManyRequests {
					break
				}
				if res.StatusCode != http.StatusForbidden || admitted > 2*tt.burst {
					t.Fatalf("unsigned request %d = %d, want 403 until the bucket of %d is empty, then 429", admitted+1, res.StatusCode, tt.burst)
				}
			}
			if regained := int(time.Since(start) / tt.interval); admitted < tt.burst || admitted > tt.burst+regained {
				t.Errorf("%d requests admitted before 429, want the burst %d and at most the %d units that came back", admitted, tt.burst, regained)
			}
			if refused := "bucket=" + tt.bucket + " ip=" + tt.ip; !strings.Contains(w.logs.String(), refused) {
				t.Errorf("no line of the log has %q for the 429", refused)
			}
			req, want := tt.other(tt.ip)
			if res, body := send(t, req); res.StatusCode != want {
				t.Errorf("%s by the same client = %d %s, want %d: it has a bucket of its own", req.Method, res.StatusCode, body, want)
			}
		})
	}
}

// files.max_concurrent_uploads is wired with its shipped 16: one more is
// refused at once, without a wait, and reads go on. The uploads stay in flight
// because the second half of their body does not come. Their client asks before
// it sends the first (Expect: 100-continue), so that once the server takes it,
// the upload has its slot.
func TestTheDefaultUploadSlotsRefuseOneMoreAtOnce(t *testing.T) {
	const slots, ip = 16, "198.51.100.1"
	w := startShippedTransfers(t)
	image := w.image(t, "image")
	asking := &http.Client{Timeout: 20 * time.Second, Transport: &http.Transport{ExpectContinueTimeout: 20 * time.Second}}
	inFlight, statuses := make([]*io.PipeWriter, slots), make(chan int, slots)
	for n := range inFlight {
		body, sender := io.Pipe()
		t.Cleanup(func() { _ = sender.Close() }) // before the app stops: cleanups run last first
		req := w.upload(t, ip, body, 4)
		req.Header.Set("Expect", "100-continue")
		go func() { statuses <- statusOf(asking, req) }()
		if _, err := io.WriteString(sender, "ha"); err != nil {
			t.Fatalf("upload %d of %d at once is not taken: %v", n+1, slots, err)
		}
		inFlight[n] = sender
	}

	sent := time.Now()
	res, body := send(t, w.upload(t, ip, strings.NewReader("more"), 4))
	if took := time.Since(sent); res.StatusCode != http.StatusServiceUnavailable || problemCode(t, body) != "server_busy" || res.Header.Get("Retry-After") != "1" || took > 3*time.Second {
		t.Errorf("one more upload = %d %s, Retry-After %q after %s; want 503 server_busy, Retry-After 1, at once", res.StatusCode, body, res.Header.Get("Retry-After"), took)
	}
	if res, body := send(t, w.request(t, ip, image, nil)); res.StatusCode != http.StatusOK {
		t.Errorf("a read meanwhile = %d %s, want 200: it has slots of its own", res.StatusCode, body)
	}
	for _, sender := range inFlight {
		if _, err := io.WriteString(sender, "lf"); err != nil {
			t.Fatal(err)
		}
		_ = sender.Close()
		if status := receiveWithin(t, statuses, 5*time.Second, "answer to an upload in flight"); status != http.StatusNoContent {
			t.Errorf("an upload in flight = %d once its body came, want 204", status)
		}
	}
}

// files.max_concurrent_reads is wired with its shipped 64: one more waits,
// is answered once one of them ends, and uploads go on. The downloads stay in
// flight because their client takes the header and leaves the body, which is
// more than the sockets' buffers hold.
func TestTheDefaultReadSlotsMakeOneMoreWait(t *testing.T) {
	const slots, ip = 64, "198.51.100.1"
	w := startShippedTransfers(t)
	image, large := w.image(t, "image"), w.image(t, strings.Repeat("a", 5<<20))
	stalling := &http.Client{Timeout: 20 * time.Second, Transport: &http.Transport{DialContext: func(ctx context.Context, network, address string) (net.Conn, error) {
		conn, err := new(net.Dialer).DialContext(ctx, network, address)
		if err != nil {
			return nil, err
		}
		return conn, conn.(*net.TCPConn).SetReadBuffer(64 << 10)
	}}}
	inFlight := make([]io.Closer, slots)
	for n := range inFlight {
		res, err := stalling.Do(w.request(t, ip, large, nil))
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = res.Body.Close() })
		if res.StatusCode != http.StatusOK {
			t.Fatalf("download %d of %d at once = %d, want 200", n+1, slots, res.StatusCode)
		}
		inFlight[n] = res.Body
	}

	waiting := w.request(t, ip, image, nil)
	answered := make(chan int, 1)
	go func() { answered <- statusOf(stalling, waiting) }()
	select {
	case status := <-answered:
		t.Fatalf("one more read = %d with %d in flight, want it to wait for one of them to end", status, slots)
	case <-time.After(300 * time.Millisecond):
	}
	if res, body := send(t, w.upload(t, ip, strings.NewReader("new"), 3)); res.StatusCode != http.StatusNoContent {
		t.Errorf("an upload meanwhile = %d %s, want 204: it has slots of its own", res.StatusCode, body)
	}
	if err := inFlight[0].Close(); err != nil {
		t.Fatal(err)
	}
	if status := receiveWithin(t, answered, 3*time.Second, "answer to the read that waited"); status != http.StatusOK {
		t.Errorf("the read that waited = %d once a download ended, want 200", status)
	}
}

// statusOf is the status that c gets for req, or 0 without an answer.
func statusOf(c *http.Client, req *http.Request) int {
	res, err := c.Do(req)
	if err != nil {
		return 0
	}
	_ = res.Body.Close()
	return res.StatusCode
}
