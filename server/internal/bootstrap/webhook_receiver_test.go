package bootstrap

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

// received is a request a receiver was sent: its headers, its body as it came, byte for byte, which is what was
// signed, and when.
type received struct {
	Header http.Header
	Body   []byte
	At     time.Time
}

// receiver is a webhook's receiver on a 127.0.0.1 literal and a port the system picks (M8 P2c spec R18), which the test
// profile's webhook.allow_cidrs admits and no resolver answers: it keeps each request it is sent, in order, and
// answers it as answer says, given the request and how many came before it. answer may act before it answers, as a
// takeover while a request is in flight. The server closes when the test ends, before the app stops.
type receiver struct {
	server *httptest.Server
	mu     sync.Mutex
	got    []received
}

// answering is a receiver's answer: its status and body.
type answering func(r received, before int) (status int, body []byte)

// answers is the answer status and body, to every request.
func answers(status int, body string) answering {
	return func(received, int) (int, []byte) { return status, []byte(body) }
}

// newReceiver starts a receiver that answers as answer says.
func newReceiver(t *testing.T, answer answering) *receiver {
	t.Helper()
	r := &receiver{}
	r.server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		body, err := io.ReadAll(req.Body)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		got := received{Header: req.Header.Clone(), Body: body, At: time.Now()}
		r.mu.Lock()
		before := len(r.got)
		r.got = append(r.got, got)
		r.mu.Unlock()
		status, answered := answer(got, before)
		w.WriteHeader(status)
		_, _ = w.Write(answered)
	}))
	t.Cleanup(r.server.Close)
	return r
}

// url is the receiver's URL with path, at its 127.0.0.1 literal.
func (r *receiver) url(path string) string { return r.server.URL + path }

// requests are the requests the receiver was sent so far, in order.
func (r *receiver) requests() []received {
	r.mu.Lock()
	defer r.mu.Unlock()
	return slices.Clone(r.got)
}

// await returns the receiver's requests once it was sent at least n, failing the test when it was not within 15 s;
// it polls, it does not sleep for a result.
func (r *receiver) await(t *testing.T, n int) []received {
	t.Helper()
	deadline := time.Now().Add(15 * time.Second)
	for {
		if got := r.requests(); len(got) >= n {
			return got
		}
		if time.Now().After(deadline) {
			t.Fatalf("the receiver was sent %d requests within 15s; want %d", len(r.requests()), n)
		}
		time.Sleep(10 * time.Millisecond)
	}
}

// verifySignature verifies signature, an X-Nerve-Signature, over body with secret as a receiver does (M8 design 3.4, M8
// P2c spec §2.5), computing it here, not with the domain's Sign: "t=<unix seconds>,v1=<hex>", v1 the lower-case hex
// HMAC-SHA256 keyed with the whole secret's bytes over "<t>.<body>", t within five minutes of now.
func verifySignature(t *testing.T, secret, signature string, body []byte) {
	t.Helper()
	stamp, v1, ok := strings.Cut(signature, ",")
	seconds, err := strconv.ParseInt(strings.TrimPrefix(stamp, "t="), 10, 64)
	if !ok || !strings.HasPrefix(stamp, "t=") || err != nil {
		t.Fatalf("signature %q; want t=<unix seconds>,v1=<hex>", signature)
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(strings.TrimPrefix(stamp, "t=") + "."))
	mac.Write(body)
	if want := "v1=" + hex.EncodeToString(mac.Sum(nil)); v1 != want {
		t.Errorf("signature %q; want %s over the body", signature, want)
	}
	if skew := time.Since(time.Unix(seconds, 0)).Abs(); skew > 5*time.Minute {
		t.Errorf("signed %s from now; want within five minutes", skew)
	}
}
