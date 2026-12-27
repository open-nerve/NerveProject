package outbound

import (
	"bytes"
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"io"
	"maps"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"golang.org/x/net/idna"
)

// postFixture is the webhook instance as the test profile configures it
// (webhook.allow_cidrs 127.0.0.1/32, ExactLocal; M8 P2c spec R18):
// receivers are httptest servers on 127.0.0.1 named by IP literal, and a
// host name is answered by the cell's resolver, never by a real one. The
// dialer connects 127.0.0.1 and sends any other address to a stand-in on
// this host, the victim, so an address the policy should refuse that is
// dialed anyway is recorded and reached without leaving this host.
type postFixture struct {
	client    *Client
	victim    atomic.Int32
	mutex     sync.Mutex
	asked     []string    // names the resolver was asked, in order
	deadlines []time.Time // each lookup's deadline, zero without one
	dialed    []string    // addresses the dialer was given, in order
}

// newPostFixture answers the n-th lookup (from 1) with answer(n); with a nil
// answer any lookup fails the test.
func newPostFixture(t *testing.T, answer func(n int) string) *postFixture {
	t.Helper()
	f := &postFixture{}
	victim := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		f.victim.Add(1)
		_, _ = io.WriteString(w, "victim")
	}))
	t.Cleanup(victim.Close)
	client, err := newClient(Options{AllowCIDRs: []netip.Prefix{netip.MustParsePrefix("127.0.0.1/32")}, UserAgent: "Nerve/test-version", ExactLocal: true}, dependencies{
		resolver: resolverFunc(func(ctx context.Context, network, name string) ([]netip.Addr, error) {
			deadline, _ := ctx.Deadline()
			f.mutex.Lock()
			f.asked, f.deadlines = append(f.asked, name), append(f.deadlines, deadline)
			n := len(f.asked)
			f.mutex.Unlock()
			if answer == nil || network != "ip" {
				t.Errorf("unexpected lookup (%q, %q)", network, name)
				return nil, errors.New("unexpected lookup")
			}
			return []netip.Addr{netip.MustParseAddr(answer(n))}, nil
		}),
		dial: func(ctx context.Context, network, address string) (net.Conn, error) {
			f.mutex.Lock()
			f.dialed = append(f.dialed, address)
			f.mutex.Unlock()
			if host, _, err := net.SplitHostPort(address); err != nil || host != "127.0.0.1" {
				address = victim.Listener.Addr().String()
			}
			return (&net.Dialer{}).DialContext(ctx, network, address)
		},
		interfaceAddrs: func() ([]net.Addr, error) { return nil, nil },
	})
	if err != nil {
		t.Fatal(err)
	}
	f.client = client
	return f
}

// calls is what the resolver was asked, with each lookup's deadline, and
// what the dialer was given.
func (f *postFixture) calls() (asked []string, deadlines []time.Time, dialed []string) {
	f.mutex.Lock()
	defer f.mutex.Unlock()
	return slices.Clone(f.asked), slices.Clone(f.deadlines), slices.Clone(f.dialed)
}

// webhookHeader is a header as the delivery worker gives it (M8 design §3.4).
func webhookHeader() http.Header {
	return http.Header{
		"Content-Type":      {"application/json"},
		"User-Agent":        {"Nerve-Webhook/test-version"},
		"X-Nerve-Event":     {"issue.updated"},
		"X-Nerve-Delivery":  {"0193a7e2-5b7c-7cc1-9d2e-1f0e4c3b2a19"},
		"X-Nerve-Signature": {"t=1767225600,v1=" + strings.Repeat("ab", 32)},
	}
}

// received is one request as the receiver saw it.
type received struct {
	method, uri, host string
	header            http.Header
	body              []byte
}

// receiver answers every request with status and answer, after reading the
// request whole.
func receiver(t *testing.T, status int, answer string) (*httptest.Server, <-chan received) {
	t.Helper()
	got := make(chan received, 8)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		if err != nil {
			t.Errorf("read the request body: %v", err)
		}
		got <- received{r.Method, r.RequestURI, r.Host, r.Header.Clone(), body}
		w.WriteHeader(status)
		_, _ = io.WriteString(w, answer)
	}))
	t.Cleanup(server.Close)
	return server, got
}

// stalling is a receiver that answers 200, sends head and then nothing more
// until the connection ends; with withStatus false it answers nothing at all.
func stalling(t *testing.T, withStatus bool, head []byte) *httptest.Server {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// The request read whole, the server notices the connection closing.
		_, _ = io.Copy(io.Discard, r.Body)
		if withStatus {
			_, _ = w.Write(head)
			w.(http.Flusher).Flush()
		}
		<-r.Context().Done()
	}))
	t.Cleanup(server.Close)
	return server
}

// A Post reaches the receiver with the caller's body and exactly the
// caller's header, whatever status it answers (M8 P2c spec §2.4). The only
// other headers are Content-Length, from the body, and Connection: close,
// from the transport Get uses too (one connection a call): no
// Accept-Encoding, no Cookie, not the link preview's user agent. The
// status, 0–999, and the body come back as answered; the caller's header is
// left as it was.
func TestPostSendsTheCallersRequestAsGiven(t *testing.T) {
	body := []byte("{\"event\":\"issue.updated\",\"name\":\"bücher\"}\n\x00\xff")
	for _, status := range []int{200, 500, 999} {
		t.Run(strconv.Itoa(status), func(t *testing.T) {
			answer := "answer " + strconv.Itoa(status)
			server, got := receiver(t, status, answer)
			header := webhookHeader()
			result, err := newPostFixture(t, nil).client.Post(t.Context(), server.URL+"/hooks/in?source=nerve", header, body)
			if err != nil || result.StatusCode != status || string(result.Body) != answer || result.Truncated {
				t.Fatalf("Post = %d %q truncated=%v, %v; want %d %q", result.StatusCode, result.Body, result.Truncated, err, status, answer)
			}
			r := <-got
			if r.method != http.MethodPost || r.uri != "/hooks/in?source=nerve" || r.host != server.Listener.Addr().String() || !bytes.Equal(r.body, body) {
				t.Errorf("the receiver saw %s %s (Host %s) with %q; want POST /hooks/in?source=nerve with the body", r.method, r.uri, r.host, r.body)
			}
			if ua := r.header.Get("User-Agent"); ua != "Nerve-Webhook/test-version" {
				t.Errorf("the receiver saw the user agent %q; want the caller's", ua)
			}
			want := webhookHeader()
			want.Set("Content-Length", strconv.Itoa(len(body)))
			want.Set("Connection", "close")
			if !maps.EqualFunc(r.header, want, slices.Equal) {
				t.Errorf("the receiver saw the header %v; want exactly %v", r.header, want)
			}
			if !maps.EqualFunc(header, webhookHeader(), slices.Equal) {
				t.Errorf("Post changed the caller's header to %v", header)
			}
		})
	}
}

// Over https a Post dials the address checked at dial time and verifies the
// certificate for the name, as Get does: IDNA's ASCII name is looked up and
// sent as SNI.
func TestPostOverHTTPS(t *testing.T) {
	certificate, roots := idnaCertificate(t)
	sni := make(chan string, 1)
	server := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusAccepted) }))
	server.TLS = &tls.Config{MinVersion: tls.VersionTLS12, Certificates: []tls.Certificate{certificate}, GetConfigForClient: func(hello *tls.ClientHelloInfo) (*tls.Config, error) { sni <- hello.ServerName; return nil, nil }}
	server.StartTLS()
	defer server.Close()
	_, port, _ := net.SplitHostPort(server.Listener.Addr().String())
	f := newPostFixture(t, func(int) string { return "127.0.0.1" })
	f.client.deps.roots = roots
	result, err := f.client.Post(t.Context(), "https://bücher.test:"+port+"/hook", webhookHeader(), []byte("{}"))
	asked, _, dialed := f.calls()
	var name string
	select {
	case name = <-sni:
	default:
	}
	if err != nil || result.StatusCode != http.StatusAccepted || !slices.Equal(asked, []string{"xn--bcher-kva.test"}) || !slices.Equal(dialed, []string{"127.0.0.1:" + port}) || name != "xn--bcher-kva.test" {
		t.Fatalf("Post over https = %d, %v; asked %v, dialed %v, SNI %q; want 202 after asking for and dialing the ASCII name's address", result.StatusCode, err, asked, dialed, name)
	}
}

// A Post follows no redirect: a 3xx is the answer, returned as it came, and
// its Location is never requested (M8 P2c spec §2.4; the worker counts it a
// failure, M8 design §3.3).
func TestPostDoesNotFollowRedirects(t *testing.T) {
	for _, status := range []int{301, 302, 303, 307, 308} {
		t.Run(strconv.Itoa(status), func(t *testing.T) {
			next, reached := receiver(t, http.StatusOK, "second")
			var requests atomic.Int32
			first := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				requests.Add(1)
				w.Header().Set("Location", next.URL+"/second")
				w.WriteHeader(status)
				_, _ = io.WriteString(w, "moved")
			}))
			defer first.Close()
			result, err := newPostFixture(t, nil).client.Post(t.Context(), first.URL+"/hook", webhookHeader(), []byte("{}"))
			if err != nil || result.StatusCode != status || string(result.Body) != "moved" {
				t.Fatalf("Post = %d %q, %v; want %d as answered", result.StatusCode, result.Body, err, status)
			}
			if requests.Load() != 1 || len(reached) != 0 {
				t.Fatalf("the receiver had %d requests and its Location %d; want 1 and 0", requests.Load(), len(reached))
			}
		})
	}
}

// Post shares Get's checks (M8 P2c spec §2.4). parseTarget refuses a host
// longer than 1024 bytes as given before any lookup or dial (T1's bound, R1;
// 1024 bytes are looked up in IDNA's ASCII form and reached). An address
// literal in the fixed deny table is refused at dial time, never dialed.
// And a name is looked up again when it is dialed, so one that answered a
// public address when Admit checked it and a private one now (DNS
// rebinding) is ErrBlocked and never connected.
func TestPostRefusesBeforeConnecting(t *testing.T) {
	server, _ := receiver(t, http.StatusOK, "reached")
	_, port, _ := net.SplitHostPort(server.Listener.Addr().String())
	for _, n := range []int{1024, 1025} {
		t.Run(fmt.Sprintf("host/%d_bytes", n), func(t *testing.T) {
			host := longHost(t, n)
			f := newPostFixture(t, func(int) string { return "127.0.0.1" })
			result, err := f.client.Post(t.Context(), "http://"+host+":"+port+"/hook", webhookHeader(), []byte("{}"))
			asked, _, dialed := f.calls()
			if n == 1025 {
				if !errors.Is(err, ErrBlocked) || len(asked) != 0 || len(dialed) != 0 {
					t.Fatalf("Post(a 1025-byte host) = %d, %v after asking %v and dialing %v; want ErrBlocked before either", result.StatusCode, err, brief(asked), dialed)
				}
				return
			}
			ascii, err2 := idna.Lookup.ToASCII(host)
			if err2 != nil {
				t.Fatal(err2)
			}
			if err != nil || result.StatusCode != http.StatusOK || !slices.Equal(asked, []string{ascii}) || !slices.Equal(dialed, []string{"127.0.0.1:" + port}) {
				t.Fatalf("Post(a 1024-byte host) = %d, %v after asking %v and dialing %v; want 200 after its ASCII form", result.StatusCode, err, brief(asked), dialed)
			}
		})
	}
	for _, raw := range []string{"http://169.254.169.254/latest/meta-data/", "http://100.100.100.200/", "http://168.63.129.16/", "http://[fd00:ec2::254]/"} {
		t.Run("fixed_deny/"+raw, func(t *testing.T) {
			f := newPostFixture(t, nil)
			result, err := f.client.Post(t.Context(), raw, webhookHeader(), []byte("{}"))
			asked, _, dialed := f.calls()
			if !errors.Is(err, ErrBlocked) || len(asked) != 0 || len(dialed) != 0 || f.victim.Load() != 0 {
				t.Fatalf("Post(%s) = %d, %v after asking %v and dialing %v; want ErrBlocked, nothing dialed", raw, result.StatusCode, err, asked, dialed)
			}
		})
	}
	t.Run("dns_rebinding", func(t *testing.T) {
		answers := []string{"8.8.8.8", "10.0.0.1"}
		f := newPostFixture(t, func(n int) string { return answers[min(n, len(answers))-1] })
		raw := "http://hook.test:" + port + "/hook"
		if err := f.client.Admit(t.Context(), raw); err != nil {
			t.Fatalf("Admit = %v while hook.test answers 8.8.8.8; want allowed", err)
		}
		result, err := f.client.Post(t.Context(), raw, webhookHeader(), []byte("{}"))
		asked, _, dialed := f.calls()
		if !errors.Is(err, ErrBlocked) || !slices.Equal(asked, []string{"hook.test", "hook.test"}) || len(dialed) != 0 || f.victim.Load() != 0 {
			t.Fatalf("Post after hook.test turned to 10.0.0.1 = %d, %v after asking %v and dialing %v; want ErrBlocked at dial time, nothing dialed", result.StatusCode, err, asked, dialed)
		}
	})
}

// A Post keeps the first 4 KiB of the answer's body (M8 P2c spec §2.4): more
// is no error but Truncated, and Post stops reading there rather than wait
// for a body that does not end.
func TestPostKeepsAtMost4KiBOfTheAnswer(t *testing.T) {
	answer := make([]byte, 64<<10)
	for i := range answer {
		answer[i] = byte('a' + i%23)
	}
	for _, tc := range []struct {
		name             string
		sent             int
		stall, truncated bool
	}{
		{"4_kib", 4 << 10, false, false},
		{"64_kib", 64 << 10, false, true},
		{"4_kib_and_1_then_nothing", 4<<10 + 1, true, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var server *httptest.Server
			if tc.stall {
				server = stalling(t, true, answer[:tc.sent])
			} else {
				server, _ = receiver(t, http.StatusOK, string(answer[:tc.sent]))
			}
			f := newPostFixture(t, nil)
			done := make(chan struct{})
			var result PostResult
			var err error
			go func() {
				defer close(done)
				result, err = f.client.Post(t.Context(), server.URL+"/hook", webhookHeader(), []byte("{}"))
			}()
			select {
			case <-done:
			case <-time.After(5 * time.Second):
				t.Fatal("Post went on reading past 4 KiB of a body that does not end")
			}
			if want := answer[:min(tc.sent, 4<<10)]; err != nil || result.StatusCode != http.StatusOK || !bytes.Equal(result.Body, want) || result.Truncated != tc.truncated {
				t.Fatalf("Post(%d bytes of answer) = %d, %d bytes, truncated=%v, %v; want 200, the first %d bytes, truncated=%v",
					tc.sent, result.StatusCode, len(result.Body), result.Truncated, err, len(want), tc.truncated)
			}
		})
	}
}

// Once the status has arrived it decides (re-106 m12): a receiver that
// answers 200 and then sends nothing more until the deadline is a 200 with
// the part that came, Truncated, and no error, so the delivery is not sent
// again.
func TestPostAnswersTheStatusWhenTheBodyStalls(t *testing.T) {
	server := stalling(t, true, []byte("accepted, and"))
	ctx, cancel := context.WithTimeout(t.Context(), 300*time.Millisecond)
	defer cancel()
	result, err := newPostFixture(t, nil).client.Post(ctx, server.URL+"/hook", webhookHeader(), []byte("{}"))
	if err != nil || result.StatusCode != http.StatusOK || string(result.Body) != "accepted, and" || !result.Truncated {
		t.Fatalf("Post(a body that stalls after 200) = %d %q truncated=%v, %v; want 200, the part that came, truncated, no error",
			result.StatusCode, result.Body, result.Truncated, err)
	}
}

// One Post is bounded by 10 seconds over all it does (M8 P2c spec §2.4): the
// lookup at dial time already has that deadline, or the caller's when it is
// earlier; a receiver that never answers ends the call with ErrTimeout at
// the deadline.
func TestPostIsBoundedByTenSeconds(t *testing.T) {
	server, _ := receiver(t, http.StatusNoContent, "")
	_, port, _ := net.SplitHostPort(server.Listener.Addr().String())
	for _, tc := range []struct {
		name   string
		caller time.Duration // the caller's own deadline, none when 0
		want   time.Duration
	}{
		{"no_caller_deadline", 0, 10 * time.Second},
		{"caller_deadline_later", time.Minute, 10 * time.Second},
		{"caller_deadline_earlier", 2 * time.Second, 2 * time.Second},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := newPostFixture(t, func(int) string { return "127.0.0.1" })
			start := time.Now()
			ctx := t.Context()
			if tc.caller > 0 {
				var cancel context.CancelFunc
				ctx, cancel = context.WithTimeout(ctx, tc.caller)
				defer cancel()
			}
			result, err := f.client.Post(ctx, "http://hook.test:"+port+"/hook", webhookHeader(), []byte("{}"))
			end := time.Now()
			_, deadlines, _ := f.calls()
			if err != nil || result.StatusCode != http.StatusNoContent || len(deadlines) != 1 {
				t.Fatalf("Post = %d, %v after %d lookups; want 204 after one", result.StatusCode, err, len(deadlines))
			}
			if d := deadlines[0]; d.Before(start.Add(tc.want)) || d.After(end.Add(tc.want)) {
				t.Fatalf("the lookup at dial time had a deadline %v after the call began; want %v", d.Sub(start), tc.want)
			}
		})
	}
	t.Run("never_answers", func(t *testing.T) {
		server := stalling(t, false, nil)
		ctx, cancel := context.WithTimeout(t.Context(), 200*time.Millisecond)
		defer cancel()
		result, err := newPostFixture(t, nil).client.Post(ctx, server.URL+"/hook", webhookHeader(), []byte("{}"))
		if !errors.Is(err, ErrTimeout) || !errors.Is(err, context.DeadlineExceeded) || result.StatusCode != 0 {
			t.Fatalf("Post(a receiver that never answers) = %d, %v; want ErrTimeout", result.StatusCode, err)
		}
	})
}
