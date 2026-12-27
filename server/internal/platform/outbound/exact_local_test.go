package outbound

import (
	"context"
	"errors"
	"net"
	"net/netip"
	"testing"
)

// With ExactLocal (the webhook instance, M8 P2b spec §2.3 and R8) an allowed
// address of this host — an interface address, loopback or unspecified —
// passes only under an allow prefix that is exactly its /32 or /128. Without
// it (link preview) the same allow lists pass those addresses as before.
func TestPolicyExactLocal(t *testing.T) {
	interfaces := []netip.Addr{netip.MustParseAddr("10.1.2.3"), netip.MustParseAddr("2001:db8::5")}
	for _, row := range []struct {
		name  string
		allow []string
		// allowed passes in both instances; exactRefuses passes only without
		// ExactLocal; blocked is outside the allow list and fails in both.
		allowed, exactRefuses, blocked []string
	}{
		{name: "interface_in_wider_prefix", allow: []string{"10.1.0.0/16"}, allowed: []string{"10.1.2.4"}, exactRefuses: []string{"10.1.2.3"}},
		{name: "interface_exact", allow: []string{"10.1.0.0/16", "10.1.2.3/32"}, allowed: []string{"10.1.2.3", "10.1.2.4"}},
		{name: "loopback_range", allow: []string{"127.0.0.0/8"}, exactRefuses: []string{"127.0.0.1", "127.0.0.2"}},
		{name: "loopback_exact", allow: []string{"127.0.0.1/32"}, allowed: []string{"127.0.0.1"}, blocked: []string{"127.0.0.2"}},
		{name: "unspecified_range", allow: []string{"0.0.0.0/8"}, exactRefuses: []string{"0.0.0.0", "0.0.0.1"}},
		{name: "unspecified_exact", allow: []string{"0.0.0.0/32"}, allowed: []string{"0.0.0.0"}, blocked: []string{"0.0.0.1"}},
		{name: "ipv6_unspecified_and_loopback", allow: []string{"::/127"}, exactRefuses: []string{"::", "::1"}},
		{name: "ipv6_unspecified_exact", allow: []string{"::/128"}, allowed: []string{"::"}, blocked: []string{"::1"}},
		{name: "ipv6_loopback_exact", allow: []string{"::1/128"}, allowed: []string{"::1"}, blocked: []string{"::"}},
		{name: "ipv6_interface_in_wider_prefix", allow: []string{"2001:db8::/32"}, allowed: []string{"2001:db8::6"}, exactRefuses: []string{"2001:db8::5"}},
		{name: "ipv6_interface_exact", allow: []string{"2001:db8::/32", "2001:db8::5/128"}, allowed: []string{"2001:db8::5", "2001:db8::6"}},
	} {
		t.Run(row.name, func(t *testing.T) {
			for _, exact := range []bool{false, true} {
				t.Run(instanceName(exact), func(t *testing.T) {
					p := policyFor(t, row.allow, interfaces, exact)
					for _, literal := range row.allowed {
						t.Run(literal, func(t *testing.T) { wantAllowed(t, p, netip.MustParseAddr(literal)) })
					}
					for _, literal := range row.exactRefuses {
						t.Run(literal, func(t *testing.T) {
							if exact {
								wantBlocked(t, p, netip.MustParseAddr(literal))
							} else {
								wantAllowed(t, p, netip.MustParseAddr(literal))
							}
						})
					}
					for _, literal := range row.blocked {
						t.Run(literal, func(t *testing.T) { wantBlocked(t, p, netip.MustParseAddr(literal)) })
					}
				})
			}
		})
	}
}

// Options.ExactLocal reaches the policy, and the rule reads the interface
// snapshot taken by the constructor.
func TestExactLocalOption(t *testing.T) {
	for _, exact := range []bool{false, true} {
		t.Run(instanceName(exact), func(t *testing.T) {
			deps := dependencies{
				resolver: resolverFunc(func(context.Context, string, string) ([]netip.Addr, error) {
					t.Error("literal reached DNS")
					return nil, errors.New("unexpected lookup")
				}),
				dial: func(context.Context, string, string) (net.Conn, error) {
					t.Error("Admit dialed")
					return nil, errors.New("unexpected dial")
				},
				interfaceAddrs: func() ([]net.Addr, error) {
					return []net.Addr{&net.IPNet{IP: net.ParseIP("10.1.2.3"), Mask: net.CIDRMask(16, 32)}}, nil
				},
			}
			c, err := newClient(Options{AllowCIDRs: []netip.Prefix{netip.MustParsePrefix("10.1.0.0/16")}, UserAgent: "Nerve/test-version", ExactLocal: exact}, deps)
			if err != nil {
				t.Fatal(err)
			}
			if err := c.Admit(t.Context(), "http://10.1.2.4/hook"); err != nil {
				t.Fatalf("Admit(10.1.2.4) = %v; want allowed", err)
			}
			err = c.Admit(t.Context(), "http://10.1.2.3/hook")
			if exact && !errors.Is(err, ErrBlocked) {
				t.Fatalf("Admit(interface address) = %v; want ErrBlocked with ExactLocal", err)
			}
			if !exact && err != nil {
				t.Fatalf("Admit(interface address) = %v; want allowed without ExactLocal", err)
			}
		})
	}
}
