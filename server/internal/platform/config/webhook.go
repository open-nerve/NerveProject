package config

import (
	"net/netip"
	"time"
)

// WebhookConfig configures webhooks. AllowCIDRs is their own allow list: the
// operator's receiver networks, off (empty) by default and settable in every
// profile (M8 design §3.5, §15 F (1)); link preview never reads it.
type WebhookConfig struct {
	AllowCIDRs []string `koanf:"allow_cidrs"`
	// DeliveryEnabled off: nothing is enqueued or sent (M8 design §3.3).
	DeliveryEnabled bool `koanf:"delivery_enabled"`
	// RetryDelays are the waits between a delivery's attempts.
	RetryDelays []time.Duration `koanf:"retry_delays"`
	// DisableAfter is how long a webhook may fail, from the first of its
	// failed requests in a row, before a delivery that used up its attempts,
	// or was blocked, turns it off; and how far behind its event the head of
	// its chain, never tried, may fall (M8 P2d spec R7, R9).
	DisableAfter time.Duration `koanf:"disable_after"`
	// RelinkInterval is how often webhook.relink opens the chains whose rows
	// are due again and takes back those whose lease ran out (M8 P2d spec
	// R11).
	RelinkInterval time.Duration `koanf:"relink_interval"`
	// LogRetention is how long a delivery's log row is kept.
	LogRetention time.Duration `koanf:"log_retention"`
	// MaxPerWorkspace caps a workspace's webhooks not deleted (M8 P2c spec R23).
	MaxPerWorkspace int `koanf:"max_per_workspace"`
}

// maxRetryDelays bounds webhook.retry_delays: a delivery is tried at most
// once more than there are delays.
const maxRetryDelays = 10

// validate checks webhook.allow_cidrs, which every profile may set (M8
// design §15 F (1)): each entry is a CIDR prefix written as its network. An
// IPv4-mapped prefix is refused as in server.trusted_proxies: the policy
// checks a mapped address's IPv4 address without the allow list, so the
// prefix would admit nothing the IPv4 rules refuse, and outbound.New, which
// compares prefixes per family, would not see one mapped onto the fixed deny
// table. A prefix holding the unspecified address (0.0.0.0/0 and ::/0 among
// them) would let a receiver be this host. The prefixes that overlap the
// fixed deny table are refused by outbound.New at startup: this package
// cannot see the table (M8 P2b spec §2.4, R9). Then the delivery's keys, in
// the bounds of M8 P2c spec §2.3 and M8 P2d spec §2.3.
func (w WebhookConfig) validate(fail func(key, format string, args ...any)) {
	for i, value := range w.AllowCIDRs {
		prefix, err := netip.ParsePrefix(value)
		switch {
		case err != nil:
			fail("webhook.allow_cidrs", "entry %d must be a CIDR prefix such as 192.168.10.0/24, got %q", i+1, value)
		case prefix != prefix.Masked():
			fail("webhook.allow_cidrs", "entry %d, %s, is not written as its network: write %s", i+1, prefix, prefix.Masked())
		case prefix.Addr().Is4In6():
			fail("webhook.allow_cidrs", "entry %d, %s, is an IPv4-mapped IPv6 prefix: write the IPv4 prefix", i+1, prefix)
		case prefix.Contains(netip.IPv4Unspecified()) || prefix.Contains(netip.IPv6Unspecified()):
			fail("webhook.allow_cidrs", "entry %d, %s, holds the unspecified address, which reaches this host: list only the receivers' networks", i+1, prefix)
		}
	}
	if n := len(w.RetryDelays); n < 1 || n > maxRetryDelays {
		fail("webhook.retry_delays", "must list from 1 to %d delays, got %d", maxRetryDelays, n)
	}
	for i, delay := range w.RetryDelays {
		if delay < time.Second {
			fail("webhook.retry_delays", "entry %d must be at least 1s, got %s", i+1, delay)
		}
	}
	for _, bound := range []struct {
		key                 string
		value, lower, upper time.Duration
	}{
		{"disable_after", w.DisableAfter, time.Second, 720 * time.Hour},
		{"relink_interval", w.RelinkInterval, time.Second, time.Hour},
	} {
		if bound.value < bound.lower || bound.value > bound.upper {
			fail("webhook."+bound.key, "must be from %s to %s, got %s", bound.lower, bound.upper, bound.value)
		}
	}
	if w.LogRetention < time.Hour {
		fail("webhook.log_retention", "must be at least 1h, got %s", w.LogRetention)
	}
	if w.MaxPerWorkspace < 1 || w.MaxPerWorkspace > 1000 {
		fail("webhook.max_per_workspace", "must be from 1 to 1000, got %d", w.MaxPerWorkspace)
	}
}
