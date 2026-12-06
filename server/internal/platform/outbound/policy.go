package outbound

import (
	"fmt"
	"net/netip"
	"slices"
)

type policy struct {
	deny       []netip.Prefix
	allow      []netip.Prefix
	local      []netip.Addr
	exactLocal bool
}

func newPolicy(allow []netip.Prefix, local []netip.Addr, exactLocal bool) (policy, error) {
	for _, prefix := range allow {
		if !prefix.IsValid() {
			return policy{}, fmt.Errorf("invalid outbound allow prefix: %s", prefix)
		}
		// No allow list passes the fixed table, so sharing an address with it
		// is a configuration error that stops New (M8 P2b spec R8, R9).
		for _, entry := range fixedDeny() {
			if entry.overlaps(prefix) {
				return policy{}, fmt.Errorf("outbound allow prefix %s overlaps the fixed deny table", prefix)
			}
		}
	}
	for _, addr := range local {
		if !addr.IsValid() || addr.Zone() != "" {
			return policy{}, fmt.Errorf("invalid outbound local address: %s", addr)
		}
	}
	return policy{deny: specialRanges(), allow: slices.Clone(allow), local: slices.Clone(local), exactLocal: exactLocal}, nil
}

func (p policy) check(addr netip.Addr) error {
	return p.checkAddr(addr, true)
}

func (p policy) checkAddr(addr netip.Addr, original bool) error {
	if !addr.IsValid() || addr.Zone() != "" {
		return ErrBlocked
	}
	// The fixed table comes before every allow rule and covers each embedded
	// address below as well (M8 P2b spec §2.3).
	if fixedDenies(addr) {
		return ErrBlocked
	}
	allowed := false
	if original {
		for _, prefix := range p.allow {
			if prefix.Contains(addr) {
				allowed = true
				break
			}
		}
	}
	if !allowed {
		for _, prefix := range p.deny {
			if prefix.Contains(addr) {
				return ErrBlocked
			}
		}
		if slices.Contains(p.local, addr) {
			return ErrBlocked
		}
	} else if p.exactLocal && p.isLocal(addr) && !p.allowsExactly(addr) {
		return ErrBlocked
	}
	// Check the original outer address before decoding any embedded address.
	// Allow rules apply only to that literal, never to its embedded payloads.
	if addr.Is4In6() {
		return p.checkAddr(addr.Unmap(), false)
	}
	if !addr.Is6() {
		return nil
	}
	bytes := addr.As16()
	switch {
	case netip.MustParsePrefix("64:ff9b::/96").Contains(addr):
		return p.checkAddr(netip.AddrFrom4([4]byte(bytes[12:16])), false)
	case netip.MustParsePrefix("2002::/16").Contains(addr):
		return p.checkAddr(netip.AddrFrom4([4]byte(bytes[2:6])), false)
	case netip.MustParsePrefix("2001::/32").Contains(addr):
		server := netip.AddrFrom4([4]byte(bytes[4:8]))
		if err := p.checkAddr(server, false); err != nil {
			return err
		}
		client := netip.AddrFrom4([4]byte{^bytes[12], ^bytes[13], ^bytes[14], ^bytes[15]})
		return p.checkAddr(client, false)
	}
	// RFC 8215 reserves 64:ff9b:1::/48 without prescribing an encoding.
	// Its entire allocation is denied above; do not guess embedded bit positions.
	return nil
}

// isLocal reports an address of this host: one from the interface snapshot,
// or a loopback or unspecified address, which reach this host without being
// interface addresses (M8 P2b spec R8).
func (p policy) isLocal(addr netip.Addr) bool {
	if slices.Contains(p.local, addr) {
		return true
	}
	for _, prefix := range []netip.Prefix{
		netip.MustParsePrefix("127.0.0.0/8"), netip.MustParsePrefix("::1/128"), // loopback
		netip.MustParsePrefix("0.0.0.0/8"), netip.MustParsePrefix("::/128"), // unspecified
	} {
		if prefix.Contains(addr) {
			return true
		}
	}
	return false
}

// allowsExactly reports an allow prefix that is this one address, its /32 or
// /128.
func (p policy) allowsExactly(addr netip.Addr) bool {
	return slices.Contains(p.allow, netip.PrefixFrom(addr, addr.BitLen()))
}
