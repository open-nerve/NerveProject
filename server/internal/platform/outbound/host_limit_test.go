package outbound

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"golang.org/x/net/idna"
)

// longHost is a host name of n bytes as given, 1024 or 1025: four labels of
// 127 ü, two bytes each, and "test", for 1025 with an "a" in front, which
// leaves it 517 code points. IDNA takes both, as it does any label of at
// most 256 code points, so net/http converts either one and goes on to dial
// it.
func longHost(t *testing.T, n int) string {
	t.Helper()
	host := strings.Repeat(strings.Repeat("ü", 127)+".", 4) + "test"
	if n == 1025 {
		host = "a" + host
	}
	if len(host) != n {
		t.Fatalf("the host is %d bytes, want %d", len(host), n)
	}
	return host
}

// brief names each host by its first 16 characters and its length.
func brief(hosts []string) []string {
	names := make([]string, 0, len(hosts))
	for _, host := range hosts {
		names = append(names, fmt.Sprintf("%.16s… (%d bytes)", host, len(host)))
	}
	return names
}

// parseTarget refuses a host longer than maxHostBytes as given: counted in
// bytes, after url.Parse has decoded it and before any IDNA (M8 P2c spec
// §2.1, R1). Percent-encoding does not shorten a host.
func TestParseTargetBoundsTheHostInBytes(t *testing.T) {
	for _, tc := range []struct {
		name, host, raw string
		refused         bool
	}{
		{"1024_bytes", longHost(t, 1024), "http://" + longHost(t, 1024) + "/", false},
		{"1025_bytes", longHost(t, 1025), "http://" + longHost(t, 1025) + "/", true},
		{"1025_bytes_percent_encoded", longHost(t, 1025), "http://" + url.PathEscape(longHost(t, 1025)) + "/", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			target, err := parseTarget(tc.raw)
			if tc.refused {
				if !errors.Is(err, ErrBlocked) {
					t.Fatalf("parseTarget(a %d-byte host) = %v; want ErrBlocked", len(tc.host), err)
				}
				return
			}
			if err != nil || target.Hostname() != tc.host {
				t.Fatalf("parseTarget(a %d-byte host) = %v; want the host as given", len(tc.host), err)
			}
		})
	}
}

// Get checks each hop's URL with parseTarget before net/http sees it, so a
// link, or a redirect's Location, whose host is longer than 1024 bytes is
// ErrBlocked before net/http converts it with IDNA, a conversion that
// ignores the deadline and costs the host's distinct code points times
// their count (the limited re-review of M8 P2b, outside its scope 1). The
// conversion runs right before the dial, which looks the converted name
// up: at 1024 bytes the resolver is asked for IDNA's ASCII form, so the
// conversion ran; at 1025 neither the resolver nor the dialer is ever
// called for the host, so it never did. Nothing here is timed.
func TestGetRefusesALongHostBeforeNetHTTPConvertsIt(t *testing.T) {
	for _, path := range []string{"link", "redirect"} {
		for _, n := range []int{1024, 1025} {
			t.Run(fmt.Sprintf("%s/%d_bytes", path, n), func(t *testing.T) {
				host := longHost(t, n)
				server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					if r.URL.Path == "/start" {
						w.Header().Set("Location", "http://"+host+"/final")
						w.WriteHeader(http.StatusFound)
						return
					}
					_, _ = io.WriteString(w, "reached "+r.URL.Path)
				}))
				defer server.Close()
				deps := fixtureDeps(t, server.Listener.Addr().String())
				var mutex sync.Mutex
				var asked []string
				deps.resolver = resolverFunc(func(_ context.Context, _, name string) ([]netip.Addr, error) {
					mutex.Lock()
					defer mutex.Unlock()
					asked = append(asked, name)
					return []netip.Addr{netip.MustParseAddr("8.8.8.8")}, nil
				})
				var dials atomic.Int32
				dial := deps.dial
				deps.dial = func(ctx context.Context, network, address string) (net.Conn, error) {
					dials.Add(1)
					return dial(ctx, network, address)
				}
				start, want := "http://"+host+"/final", []string{}
				if path == "redirect" {
					start, want = "http://preview.test/start", []string{"preview.test"}
				}
				if n == 1024 {
					ascii, err := idna.Lookup.ToASCII(host)
					if err != nil {
						t.Fatal(err)
					}
					want = append(want, ascii)
				}
				r, err := fixtureClient(t, deps).Get(t.Context(), start, testLimits())
				mutex.Lock()
				defer mutex.Unlock()
				if !slices.Equal(asked, want) || dials.Load() != int32(len(want)) {
					t.Errorf("a %d-byte host: the resolver was asked %v and the dialer called %d times; want %v and %d", n,
						brief(asked), dials.Load(), brief(want), len(want))
				}
				if n == 1025 {
					if !errors.Is(err, ErrBlocked) {
						t.Fatalf("Get(a %d-byte host) = %v; want ErrBlocked", n, err)
					}
					return
				}
				if err != nil || r.StatusCode != http.StatusOK || string(r.Body) != "reached /final" {
					t.Fatalf("Get(a %d-byte host) = %d %q, %v; want 200", n, r.StatusCode, r.Body, err)
				}
			})
		}
	}
}

// Admit checks with parseTarget too, so a host longer than 1024 bytes is
// ErrBlocked before any lookup; one of 1024 bytes is looked up as given.
func TestAdmitRefusesALongHostBeforeAnyLookup(t *testing.T) {
	for _, n := range []int{1024, 1025} {
		t.Run(fmt.Sprintf("%d_bytes", n), func(t *testing.T) {
			host := longHost(t, n)
			var asked []string
			resolve := resolverFunc(func(_ context.Context, _, name string) ([]netip.Addr, error) {
				asked = append(asked, name)
				return []netip.Addr{netip.MustParseAddr("8.8.8.8")}, nil
			})
			err := admitClient(t, Options{}, resolve).Admit(t.Context(), "https://"+host+"/hook")
			if n == 1025 {
				if !errors.Is(err, ErrBlocked) || len(asked) != 0 {
					t.Fatalf("Admit(a %d-byte host) = %v after %d lookups; want ErrBlocked after 0", n, err, len(asked))
				}
				return
			}
			if err != nil || !slices.Equal(asked, []string{host}) {
				t.Fatalf("Admit(a %d-byte host) = %v after %d lookups; want allowed after looking it up once", n, err, len(asked))
			}
		})
	}
}

// The transport reads at most 32 KiB of a response's headers (M8 P2c spec
// §2.1, the S3 transport's bound): more fails the request, which classify
// reports as ErrUnreachable; a little less is read as usual.
func TestGetReadsAtMost32KiBOfResponseHeaders(t *testing.T) {
	for _, tc := range []struct {
		name  string
		value int
		fails bool
	}{
		{"31_kib", 31 << 10, false},
		{"32_kib_value", 32 << 10, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("X-Padding", strings.Repeat("h", tc.value))
				_, _ = io.WriteString(w, "body")
			}))
			defer server.Close()
			r, err := fixtureClient(t, fixtureDeps(t, server.Listener.Addr().String())).Get(t.Context(), "http://preview.test/", testLimits())
			if tc.fails {
				if !errors.Is(err, ErrUnreachable) {
					t.Fatalf("Get(%d bytes of one header) = %d, %v; want ErrUnreachable", tc.value, r.StatusCode, err)
				}
				return
			}
			if err != nil || string(r.Body) != "body" {
				t.Fatalf("Get(%d bytes of one header) = %q, %v; want the body", tc.value, r.Body, err)
			}
		})
	}
}
