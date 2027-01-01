package idna

import (
	"net/netip"
	"net/url"
	"strings"

	"golang.org/x/net/publicsuffix"
)

// PublicDomain omits the complete host (including secret-bearing tenant
// labels), port, path and query. No IP address or single-label host leaves.
func PublicDomain(raw string) string {
	u, err := url.Parse(raw)
	if err != nil {
		return "…"
	}
	host := strings.TrimSuffix(u.Hostname(), ".")
	if _, err = netip.ParseAddr(host); err == nil {
		return "…"
	}
	base, err := publicsuffix.EffectiveTLDPlusOne(host)
	if err != nil {
		return "…"
	}
	return "…." + base
}
