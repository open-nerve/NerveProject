package outbound

import (
	"context"
	"net/netip"
	"time"
)

// admitLookupLimit bounds the name lookup of one Admit (M8 P2b spec §2.3).
const admitLookupLimit = 5 * time.Second

// Admit checks a URL against the policy and never connects: Get's syntax
// rules, then the literal address or every address the host resolves to,
// as lookupHost answers them. A refusal is ErrBlocked; a lookup that
// fails, answers nothing or reaches
// admitLookupLimit is ErrUnresolvable; once the caller's own context has
// ended, its error is returned instead (M8 P2b spec §2.3). Callers pass the
// stored normalized URL.
func (c *Client) Admit(ctx context.Context, rawURL string) error {
	target, err := parseTarget(rawURL)
	if err != nil {
		return err
	}
	host := target.Hostname()
	if address, err := netip.ParseAddr(host); err == nil {
		return c.policy.check(address)
	}
	lookup, cancel := context.WithTimeout(ctx, admitLookupLimit)
	defer cancel()
	addresses, err := c.lookupHost(lookup, host)
	if err != nil || len(addresses) == 0 {
		if ended := ctx.Err(); ended != nil {
			return ended
		}
		return ErrUnresolvable
	}
	for _, address := range addresses {
		if err := c.policy.check(address); err != nil {
			return err
		}
	}
	return nil
}
