package outbound

import (
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"slices"
	"sync"
	"testing"
)

// A resolver may answer an IPv4 address in its IPv4-mapped IPv6 form, as
// Go's own resolver answers a name of the hosts file. Admit and Get judge,
// and Get dials, the IPv4 address it maps, as they do the same address
// answered as IPv4 (the whole-branch review of M8 P2b, Minor 1); a mapped
// answer with a zone is still refused, as any zoned answer is. A mapped
// literal in the URL keeps its own rule (policy_test.go).
func TestAResolvedMappedAddressIsJudgedAndDialedAsIPv4(t *testing.T) {
	for _, row := range []struct {
		name, allow string
		exact       bool
		answer      string
		// dialed is the address Get dials, "" when both refuse.
		dialed string
	}{
		{"private_under_its_allow_list", "10.1.0.0/16", false, "::ffff:10.1.2.4", "10.1.2.4:80"},
		{"metadata_under_no_allow_list", "", false, "::ffff:169.254.169.254", ""},
		{"loopback_allowed_exactly", "127.0.0.1/32", true, "::ffff:127.0.0.1", "127.0.0.1:80"},
		{"loopback_in_a_wider_prefix", "127.0.0.0/8", true, "::ffff:127.0.0.1", ""},
		{"zoned", "10.1.0.0/16", false, "::ffff:10.1.2.4%eth0", ""},
	} {
		options := Options{UserAgent: "Nerve/test-version", ExactLocal: row.exact}
		if row.allow != "" {
			options.AllowCIDRs = []netip.Prefix{netip.MustParsePrefix(row.allow)}
		}
		resolve := resolverFunc(func(context.Context, string, string) ([]netip.Addr, error) {
			return []netip.Addr{netip.MustParseAddr(row.answer)}, nil
		})
		t.Run(row.name+"/admit", func(t *testing.T) {
			err := admitClient(t, options, resolve).Admit(t.Context(), "http://hook.test/events")
			if row.dialed != "" && err != nil {
				t.Fatalf("Admit(answer %s, allow %q) = %v; want allowed", row.answer, row.allow, err)
			}
			if row.dialed == "" && !errors.Is(err, ErrBlocked) {
				t.Fatalf("Admit(answer %s, allow %q) = %v; want ErrBlocked", row.answer, row.allow, err)
			}
		})
		t.Run(row.name+"/get", func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = io.WriteString(w, "reached") }))
			defer server.Close()
			deps := fixtureDeps(t, server.Listener.Addr().String())
			deps.resolver = resolve
			var mutex sync.Mutex
			var dialed []string
			dial := deps.dial
			deps.dial = func(ctx context.Context, network, address string) (net.Conn, error) {
				mutex.Lock()
				dialed = append(dialed, address)
				mutex.Unlock()
				return dial(ctx, network, address)
			}
			c, err := newClient(options, deps)
			if err != nil {
				t.Fatal(err)
			}
			r, err := c.Get(t.Context(), "http://hook.test/events", testLimits())
			mutex.Lock()
			defer mutex.Unlock()
			if row.dialed != "" && (err != nil || string(r.Body) != "reached" || !slices.Equal(dialed, []string{row.dialed})) {
				t.Fatalf("Get(answer %s, allow %q) = %q, %v after dialing %v; want it reached through %s", row.answer, row.allow,
					r.Body, err, dialed, row.dialed)
			}
			if row.dialed == "" && (!errors.Is(err, ErrBlocked) || len(dialed) != 0) {
				t.Fatalf("Get(answer %s, allow %q) = %v after dialing %v; want ErrBlocked before any dial", row.answer, row.allow,
					err, dialed)
			}
		})
	}
}
