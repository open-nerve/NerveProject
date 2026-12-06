package config

import (
	"bytes"
	"log/slog"
	"slices"
	"strings"
	"testing"
)

// loadWebhook loads a profile whose own file sets webhook.allow_cidrs to yaml,
// when given, under the environment every profile needs plus values.
func loadWebhook(profile, yaml string, values ...string) (Config, error) {
	file := ""
	if yaml != "" {
		file = "webhook:\n  allow_cidrs: " + yaml + "\n"
	}
	return Load(Sources{Embedded: embedded(map[string]string{profile: file}), Environ: append([]string{
		"NERVE_ENV=" + profile, "NERVE_DATABASE__URL=postgres://test", "NERVE_AUTH__JWT__PRIVATE_KEY_FILE=/test/key",
	}, values...)})
}

// webhook.allow_cidrs is the webhook instance's own allow list: every profile,
// prod included, may set it, in YAML or as a comma list in the environment,
// and it never reaches outbound.allow_cidrs (M8 P2b spec §2.4, R9; M8 design
// §15 F (1)). Adding a test-only rule fails the dev and prod cells.
func TestWebhookAllowCIDRsLoads(t *testing.T) {
	lan := []string{"10.77.0.0/16", "192.168.10.5/32", "fd12:3456::/48"}
	for _, profile := range []string{EnvDev, EnvTest, EnvProd} {
		for _, tt := range []struct {
			name, yaml string
			env        []string
			want       []string
		}{
			{name: "unset"},
			{name: "empty YAML", yaml: "[]"},
			{name: "YAML", yaml: "[10.77.0.0/16, 192.168.10.5/32, 'fd12:3456::/48']", want: lan},
			{name: "exact loopback", yaml: "[127.0.0.1/32, '::1/128']", want: []string{"127.0.0.1/32", "::1/128"}},
			{name: "comma environment overrides YAML", yaml: "[192.0.2.0/24]",
				env: []string{"NERVE_WEBHOOK__ALLOW_CIDRS= 10.77.0.0/16 , 192.168.10.5/32 , fd12:3456::/48 "}, want: lan},
			{name: "empty environment clears YAML", yaml: "[10.77.0.0/16]", env: []string{"NERVE_WEBHOOK__ALLOW_CIDRS="}},
		} {
			t.Run(profile+"/"+tt.name, func(t *testing.T) {
				cfg, err := loadWebhook(profile, tt.yaml, tt.env...)
				if err != nil || !slices.Equal(cfg.Webhook.AllowCIDRs, tt.want) {
					t.Fatalf("Load() webhook allow CIDRs = %v, %v; want %v", cfg.Webhook.AllowCIDRs, err, tt.want)
				}
				if len(cfg.Outbound.AllowCIDRs) != 0 {
					t.Fatalf("Load() outbound allow CIDRs = %v; want the webhook list kept apart", cfg.Outbound.AllowCIDRs)
				}
			})
		}
	}
}

// Each entry must be a CIDR prefix written as its network; an IPv4-mapped
// prefix and one holding the unspecified address are refused in every
// profile, from either source, and the error names the key and the entry (M8
// P2b spec §2.4). The mapped prefixes onto the fixed deny table are refused
// only here: outbound.New's overlap check compares prefixes per family.
func TestWebhookAllowCIDRsRefuses(t *testing.T) {
	for _, tt := range []struct {
		name, value, says string
	}{
		{"ipv4 everything", "0.0.0.0/0", "unspecified"},
		{"ipv6 everything", "::/0", "unspecified"},
		{"ipv4 this network", "0.0.0.0/8", "unspecified"},
		{"ipv6 unspecified", "::/128", "unspecified"},
		{"mapped private", "::ffff:10.0.0.0/104", "IPv4-mapped"},
		{"mapped link-local", "::ffff:169.254.0.0/112", "IPv4-mapped"},
		{"mapped azure", "::ffff:168.63.129.16/128", "IPv4-mapped"},
		{"not a network", "10.1.2.3/16", "write 10.1.0.0/16"},
		{"ipv6 not a network", "fd12:3456::1/48", "write fd12:3456::/48"},
		{"no prefix length", "10.1.2.3", "CIDR"},
		{"host name", "receiver.lan", "CIDR"},
		{"zone", "fd12:3456::1%en0/128", "CIDR"},
		{"empty", "", "CIDR"},
	} {
		for _, profile := range []string{EnvDev, EnvTest, EnvProd} {
			for _, source := range []struct {
				name, yaml string
				env        []string
			}{
				{name: "yaml", yaml: "[10.77.0.0/16, '" + tt.value + "']"},
				{name: "environment", env: []string{"NERVE_WEBHOOK__ALLOW_CIDRS=10.77.0.0/16," + tt.value}},
			} {
				t.Run(tt.name+"/"+profile+"/"+source.name, func(t *testing.T) {
					_, err := loadWebhook(profile, source.yaml, source.env...)
					if err == nil || !strings.Contains(err.Error(), "webhook.allow_cidrs: entry 2") || !strings.Contains(err.Error(), tt.says) {
						t.Fatalf("Load() error = %v; want webhook.allow_cidrs entry 2 refused (%s)", err, tt.says)
					}
				})
			}
		}
	}
}

// The configuration log carries the webhook group next to, and apart from,
// the outbound one.
func TestWebhookConfigLogValue(t *testing.T) {
	cfg := validConfig()
	cfg.Outbound.AllowCIDRs = []string{"127.0.0.1/32"}
	cfg.Webhook.AllowCIDRs = []string{"10.77.0.0/16", "fd12:3456::/48"}
	for format, want := range map[string][]string{
		"text": {"config.webhook.allow_cidrs=10.77.0.0/16,fd12:3456::/48", "config.outbound.allow_cidrs=127.0.0.1/32"},
		"json": {`"webhook":{"allow_cidrs":"10.77.0.0/16,fd12:3456::/48"}`, `"outbound":{"allow_cidrs":"127.0.0.1/32"}`},
	} {
		t.Run(format, func(t *testing.T) {
			var logs bytes.Buffer
			var handler slog.Handler = slog.NewTextHandler(&logs, nil)
			if format == "json" {
				handler = slog.NewJSONHandler(&logs, nil)
			}
			slog.New(handler).Info("configuration loaded", "config", cfg)
			for _, value := range want {
				if !strings.Contains(logs.String(), value) {
					t.Errorf("configuration log lacks %s: %s", value, logs.String())
				}
			}
		})
	}
}
