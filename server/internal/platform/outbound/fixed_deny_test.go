package outbound

import (
	"context"
	"errors"
	"net"
	"net/netip"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
)

// wantFixed is the fixed deny table of M8 P2b spec §2.3, written out
// independently of fixedDeny, with addresses each entry must refuse.
var wantFixed = []struct {
	prefix, except string
	inside         []string
}{
	{"169.254.0.0/16", "", []string{"169.254.0.0", "169.254.169.254", "169.254.255.255"}},
	{"fe80::/10", "", []string{"fe80::", "fe80::a9fe:a9fe", "febf:ffff:ffff:ffff:ffff:ffff:ffff:ffff"}},
	{"100.100.100.200/32", "", []string{"100.100.100.200"}},
	{"fd00:ec2::254/128", "", []string{"fd00:ec2::254"}},
	{"fd00:ec2::23/128", "", []string{"fd00:ec2::23"}},
	{"fd20:ce::254/128", "", []string{"fd20:ce::254"}},
	{"168.63.129.16/32", "", []string{"168.63.129.16"}},
	{"::/96", "::/127", []string{"::2", "::7f00:1", "::a9fe:a9fe", "::ffff:ffff"}},
	{"::ffff:0:0:0/96", "", []string{"::ffff:0:0:0", "::ffff:0:7f00:1", "::ffff:0:a9fe:a9fe", "::ffff:0:ffff:ffff"}},
}

func TestFixedDenyTable(t *testing.T) {
	want := make([]fixedEntry, 0, len(wantFixed))
	for _, row := range wantFixed {
		entry := fixedEntry{prefix: netip.MustParsePrefix(row.prefix)}
		if row.except != "" {
			entry.except = netip.MustParsePrefix(row.except)
		}
		want = append(want, entry)
	}
	if got := fixedDeny(); !slices.Equal(got, want) {
		t.Fatalf("fixedDeny() = %v, want the nine entries %v", got, want)
	}
}

func TestFixedDenyRefusesEveryEntry(t *testing.T) {
	for _, row := range wantFixed {
		prefix := netip.MustParsePrefix(row.prefix)
		t.Run(row.prefix, func(t *testing.T) {
			for _, exact := range []bool{false, true} {
				t.Run(instanceName(exact), func(t *testing.T) {
					p := policyFor(t, nil, nil, exact)
					for _, literal := range row.inside {
						t.Run("no_allow/"+literal, func(t *testing.T) { wantBlocked(t, p, netip.MustParseAddr(literal)) })
					}
				})
			}
			// A policy written without newPolicy, allowing exactly this entry
			// and holding no special ranges, still refuses it: the fixed table
			// is checked before the allow list.
			bypass := policy{allow: []netip.Prefix{prefix}}
			for _, literal := range row.inside {
				t.Run("allow_bypassing_construction/"+literal, func(t *testing.T) { wantBlocked(t, bypass, netip.MustParseAddr(literal)) })
			}
		})
	}
	t.Run("azure_under_its_own_allow_list", func(t *testing.T) {
		p := policy{deny: specialRanges(), allow: []netip.Prefix{netip.MustParsePrefix("168.63.0.0/16")}}
		wantBlocked(t, p, netip.MustParseAddr("168.63.129.16"))
		wantAllowed(t, p, netip.MustParseAddr("168.63.129.17"))
	})
	t.Run("unspecified_and_loopback_keep_their_own_rules", func(t *testing.T) {
		for _, literal := range []string{"::", "::1"} {
			wantBlocked(t, policyFor(t, nil, nil, false), netip.MustParseAddr(literal))
			wantBlocked(t, policyFor(t, nil, nil, true), netip.MustParseAddr(literal))
			// Outside the fixed table: an allow list written directly passes them.
			wantAllowed(t, policy{allow: []netip.Prefix{netip.MustParsePrefix("::/127")}}, netip.MustParseAddr(literal))
		}
	})
	t.Run("zoned_forms", func(t *testing.T) {
		p := policy{allow: []netip.Prefix{netip.MustParsePrefix("::/0")}}
		for _, literal := range []string{"fe80::a9fe:a9fe%en0", "fd00:ec2::254%eth0", "fd20:ce::254%1", "::7f00:1%lo0"} {
			t.Run(literal, func(t *testing.T) { wantBlocked(t, p, netip.MustParseAddr(literal)) })
		}
	})
}

// Each embedding decoded by checkAddr carries a fixed address. With the outer
// range allowed, the public payload passes and the fixed payload does not.
func TestFixedDenyEmbedded(t *testing.T) {
	for _, literal := range []string{
		"::ffff:168.63.129.16", "::ffff:169.254.169.254", "::ffff:100.100.100.200",
		"64:ff9b::a83f:8110", "64:ff9b::6464:64c8", "2002:a83f:8110::1", "2002:a9fe:a9fe::1",
		"2001:0:a83f:8110:8000:63bf:fefe:fefe", "2001:0:808:808:8000:63bf:57c0:7eef",
	} {
		t.Run("no_allow/"+literal, func(t *testing.T) { wantBlocked(t, policyFor(t, nil, nil, false), netip.MustParseAddr(literal)) })
	}
	for _, row := range []struct{ name, allow, public, fixed string }{
		{"mapped", "::ffff:0:0/96", "::ffff:8.8.8.8", "::ffff:168.63.129.16"},
		{"nat64", "64:ff9b::/96", "64:ff9b::808:808", "64:ff9b::a83f:8110"},
		{"6to4", "2002::/16", "2002:808:808::1", "2002:a83f:8110::1"},
		{"teredo_server", "2001::/32", "2001:0:808:808:8000:63bf:fefe:fefe", "2001:0:a83f:8110:8000:63bf:fefe:fefe"},
		{"teredo_client", "2001::/32", "2001:0:808:808:8000:63bf:fefe:fefe", "2001:0:808:808:8000:63bf:57c0:7eef"},
	} {
		for _, exact := range []bool{false, true} {
			t.Run("outer_allowed/"+row.name+"/"+instanceName(exact), func(t *testing.T) {
				p := policyFor(t, []string{row.allow}, nil, exact)
				wantAllowed(t, p, netip.MustParseAddr(row.public))
				wantBlocked(t, p, netip.MustParseAddr(row.fixed))
			})
		}
	}
}

// R8 and R9 of M8 P2b spec: an allow prefix sharing an address with the fixed
// table makes outbound.New fail, for either instance.
func TestFixedDenyOverlapFailsConstruction(t *testing.T) {
	overlapping := []string{
		"169.254.169.0/24", "fe80::/64", "168.63.0.0/16", "fd00::/8", "fd20::/16", "::/64",
		"100.100.0.0/16", "0.0.0.0/0", "::/0", "::2/128", "168.63.129.16/24", "::ffff:0:a00:0/104",
	}
	for _, row := range wantFixed {
		overlapping = append(overlapping, row.prefix)
	}
	separate := []string{
		"10.1.0.0/16", "2000::/3", "::1/128", "127.0.0.1/32", "::/128", "::/127",
		"168.63.129.17/32", "fd00:ec2::22/128", "::1:0:0/96", "::ffff:0:0/96", "::fffe:0:0:0/96",
	}
	for _, exact := range []bool{false, true} {
		t.Run(instanceName(exact), func(t *testing.T) {
			for _, value := range overlapping {
				t.Run("refused/"+value, func(t *testing.T) {
					allow := []netip.Prefix{netip.MustParsePrefix("10.1.0.0/16"), netip.MustParsePrefix(value)}
					client, err := New(Options{AllowCIDRs: allow, UserAgent: "Nerve/test-version", ExactLocal: exact})
					if err == nil || client != nil {
						t.Fatalf("New(allow %s) = %v, %v; want a construction error", value, client, err)
					}
					if !strings.Contains(err.Error(), value) {
						t.Fatalf("New(allow %s) error %q does not name the prefix", value, err)
					}
				})
			}
			for _, value := range separate {
				t.Run("accepted/"+value, func(t *testing.T) {
					allow := []netip.Prefix{netip.MustParsePrefix(value)}
					if _, err := New(Options{AllowCIDRs: allow, UserAgent: "Nerve/test-version", ExactLocal: exact}); err != nil {
						t.Fatalf("New(allow %s) = %v; want a client", value, err)
					}
				})
			}
		})
	}
}

// The link preview instance's Get refuses the fixed table before any dial,
// both for a resolved name and for a literal it used to pass.
func TestFixedDenyAppliesToGet(t *testing.T) {
	for _, row := range []struct{ name, target, answer string }{
		{"resolved_azure", "http://preview.test/", "168.63.129.16"},
		{"literal_ipv4_compatible", "http://[::7f00:1]/", ""},
		{"literal_gcp_ipv6", "http://[fd20:ce::254]/computeMetadata/v1/", ""},
		{"literal_ipv4_translated", "http://[::ffff:0:a9fe:a9fe]/latest/meta-data/", ""},
	} {
		t.Run(row.name, func(t *testing.T) {
			deps := fixtureDeps(t, "")
			deps.resolver = resolverFunc(func(_ context.Context, _, host string) ([]netip.Addr, error) {
				if row.answer == "" {
					t.Errorf("literal %s reached DNS as %q", row.target, host)
					return nil, errors.New("unexpected lookup")
				}
				return []netip.Addr{netip.MustParseAddr(row.answer)}, nil
			})
			var dials atomic.Int32
			deps.dial = func(context.Context, string, string) (net.Conn, error) {
				dials.Add(1)
				return nil, errors.New("unexpected dial")
			}
			if _, err := fixtureClient(t, deps).Get(t.Context(), row.target, testLimits()); !errors.Is(err, ErrBlocked) || dials.Load() != 0 {
				t.Fatalf("Get(%s) = %v after %d dials; want ErrBlocked before dialing", row.target, err, dials.Load())
			}
		})
	}
}

func policyFor(t *testing.T, allow []string, local []netip.Addr, exact bool) policy {
	t.Helper()
	prefixes := make([]netip.Prefix, 0, len(allow))
	for _, value := range allow {
		prefixes = append(prefixes, netip.MustParsePrefix(value))
	}
	p, err := newPolicy(prefixes, local, exact)
	if err != nil {
		t.Fatal(err)
	}
	return p
}

func instanceName(exact bool) string {
	if exact {
		return "exact_local"
	}
	return "link_preview"
}
