package outbound

import (
	"context"
	"errors"
	"net"
	"net/netip"
	"sync/atomic"
	"testing"
	"time"
)

// admitClient builds a client whose dialer fails the test: Admit never
// connects (M8 P2b spec §2.3).
func admitClient(t *testing.T, options Options, resolve resolverFunc) *Client {
	t.Helper()
	options.UserAgent = "Nerve/test-version"
	c, err := newClient(options, dependencies{
		resolver: resolve,
		dial: func(_ context.Context, _, address string) (net.Conn, error) {
			t.Errorf("Admit dialed %s", address)
			return nil, errors.New("Admit must not dial")
		},
		interfaceAddrs: func() ([]net.Addr, error) { return nil, nil },
	})
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func noLookup(t *testing.T) resolverFunc {
	return func(_ context.Context, _, host string) ([]netip.Addr, error) {
		t.Errorf("unexpected lookup of %q", host)
		return nil, errors.New("unexpected lookup")
	}
}

func answer(t *testing.T, lookups *atomic.Int32, literals ...string) resolverFunc {
	return func(_ context.Context, network, host string) ([]netip.Addr, error) {
		lookups.Add(1)
		if network != "ip" || host != "hook.test" {
			t.Errorf("lookup(%q, %q), want (ip, hook.test)", network, host)
		}
		addresses := make([]netip.Addr, 0, len(literals))
		for _, literal := range literals {
			addresses = append(addresses, netip.MustParseAddr(literal))
		}
		return addresses, nil
	}
}

func TestAdmitSyntax(t *testing.T) {
	for _, raw := range []string{
		"ftp://hook.test/", "http://user:pw@hook.test/", "http://[fe80::1%25en0]/", "http://[fd00:ec2::254%25eth0]/",
		"http://hook.test:abc/", "http://hook.test:65536/", "http://hook.test:/", "http:///path", "mailto:ops@hook.test",
		"http://[hook.test]/", "http://hook.test/\x00",
	} {
		t.Run(raw, func(t *testing.T) {
			if err := admitClient(t, Options{}, noLookup(t)).Admit(t.Context(), raw); !errors.Is(err, ErrBlocked) {
				t.Fatalf("Admit(%q) = %v; want ErrBlocked", raw, err)
			}
		})
	}
}

func TestAdmitLiterals(t *testing.T) {
	for _, raw := range []string{"http://8.8.8.8/hook", "https://[2001:4860:4860::8888]:8443/x?y=1", "HTTPS://1.1.1.1:443/"} {
		t.Run("allowed/"+raw, func(t *testing.T) {
			if err := admitClient(t, Options{}, noLookup(t)).Admit(t.Context(), raw); err != nil {
				t.Fatalf("Admit(%q) = %v; want allowed", raw, err)
			}
		})
	}
	for _, raw := range []string{
		"http://10.0.0.1/", "http://127.0.0.1:9/", "http://169.254.169.254/latest/meta-data/", "http://168.63.129.16/",
		"http://[::ffff:168.63.129.16]/", "http://[fd00:ec2::254]/", "http://[fd00:ec2::23]/", "http://[fd20:ce::254]/",
		"http://100.100.100.200/", "http://[::7f00:1]/", "http://[::1]/", "http://0.0.0.0/",
	} {
		t.Run("blocked/"+raw, func(t *testing.T) {
			if err := admitClient(t, Options{}, noLookup(t)).Admit(t.Context(), raw); !errors.Is(err, ErrBlocked) {
				t.Fatalf("Admit(%q) = %v; want ErrBlocked", raw, err)
			}
		})
	}
}

// Every candidate is checked; one refused candidate refuses the URL.
func TestAdmitChecksEveryCandidate(t *testing.T) {
	loopback := Options{AllowCIDRs: []netip.Prefix{netip.MustParsePrefix("127.0.0.1/32")}, ExactLocal: true}
	for _, row := range []struct {
		name    string
		options Options
		answers []string
		allowed bool
	}{
		{"public_then_private", Options{}, []string{"8.8.8.8", "10.0.0.1"}, false},
		{"private_then_public", Options{}, []string{"10.0.0.1", "8.8.8.8"}, false},
		{"public_then_fixed", Options{}, []string{"8.8.8.8", "168.63.129.16"}, false},
		{"all_public", Options{}, []string{"8.8.8.8", "1.1.1.1", "2001:4860:4860::8888"}, true},
		{"allowed_loopback_only", loopback, []string{"127.0.0.1"}, true},
		{"loopback_of_both_families", loopback, []string{"127.0.0.1", "::1"}, false},
	} {
		t.Run(row.name, func(t *testing.T) {
			var lookups atomic.Int32
			err := admitClient(t, row.options, answer(t, &lookups, row.answers...)).Admit(t.Context(), "https://hook.test/events")
			if row.allowed && err != nil {
				t.Fatalf("Admit(%v) = %v; want allowed", row.answers, err)
			}
			if !row.allowed && !errors.Is(err, ErrBlocked) {
				t.Fatalf("Admit(%v) = %v; want ErrBlocked", row.answers, err)
			}
			if lookups.Load() != 1 {
				t.Fatalf("lookups=%d, want 1", lookups.Load())
			}
		})
	}
}

// A failed lookup within Admit's own five-second limit is ErrUnresolvable.
func TestAdmitUnresolvable(t *testing.T) {
	wantUnresolvable := func(t *testing.T, err error) {
		t.Helper()
		if !errors.Is(err, ErrUnresolvable) || errors.Is(err, ErrBlocked) || errors.Is(err, context.DeadlineExceeded) {
			t.Fatalf("Admit() = %v; want only ErrUnresolvable", err)
		}
	}
	for _, row := range []struct {
		name    string
		resolve resolverFunc
	}{
		{"lookup_error", func(context.Context, string, string) ([]netip.Addr, error) {
			return nil, &net.DNSError{Err: "no such host", Name: "hook.test", IsNotFound: true}
		}},
		{"empty_answer", func(context.Context, string, string) ([]netip.Addr, error) { return nil, nil }},
	} {
		t.Run(row.name, func(t *testing.T) {
			wantUnresolvable(t, admitClient(t, Options{}, row.resolve).Admit(t.Context(), "http://hook.test/"))
		})
	}
	t.Run("lookup_limit", func(t *testing.T) {
		resolve := resolverFunc(func(ctx context.Context, _, _ string) ([]netip.Addr, error) {
			deadline, ok := ctx.Deadline()
			if left := time.Until(deadline); !ok || left > 5*time.Second || left < 4*time.Second {
				t.Errorf("lookup deadline set=%t in %s; want five seconds", ok, left)
			}
			return nil, &net.DNSError{Err: "i/o timeout", Name: "hook.test", IsTimeout: true}
		})
		wantUnresolvable(t, admitClient(t, Options{}, resolve).Admit(t.Context(), "http://hook.test/"))
	})
}

// The caller's own ended context is answered as itself (M8 P2b spec §2.3,
// re-105 m10), never as ErrUnresolvable.
func TestAdmitCallerContext(t *testing.T) {
	canceled, cancel := context.WithCancel(t.Context())
	cancel()
	expired, stop := context.WithDeadline(t.Context(), time.Now().Add(-time.Second))
	defer stop()
	for _, row := range []struct {
		name string
		ctx  context.Context
		want error
	}{
		{"canceled", canceled, context.Canceled},
		{"deadline", expired, context.DeadlineExceeded},
	} {
		t.Run(row.name, func(t *testing.T) {
			resolve := resolverFunc(func(ctx context.Context, _, _ string) ([]netip.Addr, error) { return nil, ctx.Err() })
			err := admitClient(t, Options{}, resolve).Admit(row.ctx, "http://hook.test/")
			if !errors.Is(err, row.want) || errors.Is(err, ErrUnresolvable) {
				t.Fatalf("Admit() = %v; want %v and not ErrUnresolvable", err, row.want)
			}
		})
	}
}

func TestAdmitNeverDials(t *testing.T) {
	var lookups, dials atomic.Int32
	c, err := newClient(Options{UserAgent: "Nerve/test-version"}, dependencies{
		resolver: answer(t, &lookups, "8.8.8.8", "2001:4860:4860::8888"),
		dial: func(context.Context, string, string) (net.Conn, error) {
			dials.Add(1)
			return nil, errors.New("Admit must not dial")
		},
		interfaceAddrs: func() ([]net.Addr, error) { return nil, nil },
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, raw := range []string{"https://hook.test/events", "http://8.8.8.8:8080/events"} {
		if err := c.Admit(t.Context(), raw); err != nil {
			t.Fatalf("Admit(%q) = %v; want allowed", raw, err)
		}
	}
	if lookups.Load() != 1 || dials.Load() != 0 {
		t.Fatalf("lookups=%d dials=%d; want one lookup and no dial", lookups.Load(), dials.Load())
	}
}
