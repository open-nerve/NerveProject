package outbound

import "net/netip"

// fixedEntry denies its prefix except the addresses in except, which other
// rules already govern. A zero except denies the whole prefix.
type fixedEntry struct {
	prefix, except netip.Prefix
}

// fixedDeny returns an owned copy of the table that no allow list passes, in
// both outbound instances (M8 P2b spec §2.3, R8): cloud metadata and
// credential endpoints, some of them public addresses. It is kept apart from
// specialRanges, which follows the IANA registries exactly.
func fixedDeny() []fixedEntry {
	return []fixedEntry{
		{prefix: netip.MustParsePrefix("169.254.0.0/16")},     // IPv4 link-local
		{prefix: netip.MustParsePrefix("fe80::/10")},          // IPv6 link-local
		{prefix: netip.MustParsePrefix("100.100.100.200/32")}, // Alibaba Cloud metadata
		{prefix: netip.MustParsePrefix("fd00:ec2::254/128")},  // AWS metadata
		{prefix: netip.MustParsePrefix("fd00:ec2::23/128")},   // AWS EKS Pod Identity
		{prefix: netip.MustParsePrefix("fd20:ce::254/128")},   // GCP metadata, IPv6-only instances
		{prefix: netip.MustParsePrefix("168.63.129.16/32")},   // Azure host
		// Deprecated IPv4-compatible IPv6; :: and ::1 stay with the special
		// ranges and the local rule.
		{prefix: netip.MustParsePrefix("::/96"), except: netip.MustParsePrefix("::/127")},
		// IPv4-translated IPv6 (RFC 2765), of the same kind: checkAddr does not
		// decode the IPv4 address it embeds (the whole-branch review of M8
		// P2b, Observation 1).
		{prefix: netip.MustParsePrefix("::ffff:0:0:0/96")},
	}
}

func (e fixedEntry) denies(addr netip.Addr) bool {
	return e.prefix.Contains(addr) && !e.except.Contains(addr)
}

// overlaps reports whether allow shares any address the entry denies, that is,
// whether it meets the prefix without lying wholly inside the exception.
func (e fixedEntry) overlaps(allow netip.Prefix) bool {
	inside := e.except.IsValid() && allow.Bits() >= e.except.Bits() && e.except.Contains(allow.Addr())
	return allow.Overlaps(e.prefix) && !inside
}

func fixedDenies(addr netip.Addr) bool {
	for _, entry := range fixedDeny() {
		if entry.denies(addr) {
			return true
		}
	}
	return false
}
