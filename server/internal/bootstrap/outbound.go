package bootstrap

import (
	"fmt"
	"net/netip"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/outbound"
)

// newOutbound constructs the link preview's client, which names version to
// the sites it reads, and its fixed address policy from validated
// configuration, outbound.allow_cidrs. Parsing here also rejects invalid
// directly supplied values.
func newOutbound(cfg config.Config, version string) (*outbound.Client, error) {
	return outboundClient("outbound.allow_cidrs", cfg.Outbound.AllowCIDRs, outbound.Options{UserAgent: "Nerve/" + version + " (+link preview)"})
}

// newWebhookOutbound constructs the webhook instance of the outbound client
// from its own allow list, webhook.allow_cidrs, never the link preview's
// (M8 design 3.5, M8 P2b spec §2.10, R8): an address of this host passes
// it only when an allow prefix is exactly that address (ExactLocal). A
// prefix the fixed deny table overlaps fails it, naming the key and the
// prefix, so that serve does not start (spec R9, re-105 m6).
func newWebhookOutbound(cfg config.Config) (*outbound.Client, error) {
	return outboundClient("webhook.allow_cidrs", cfg.Webhook.AllowCIDRs, outbound.Options{ExactLocal: true})
}

// outboundClient constructs a client of options with the prefixes values,
// configuration's key, allows: its errors, the parse's and the policy's,
// each names key.
func outboundClient(key string, values []string, options outbound.Options) (*outbound.Client, error) {
	options.AllowCIDRs = make([]netip.Prefix, len(values))
	for i, value := range values {
		prefix, err := netip.ParsePrefix(value)
		if err != nil {
			return nil, fmt.Errorf("parse %s entry %d: %w", key, i+1, err)
		}
		options.AllowCIDRs[i] = prefix
	}
	client, err := outbound.New(options)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", key, err)
	}
	return client, nil
}
