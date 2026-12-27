package config

import (
	"bytes"
	"log/slog"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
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
		"json": {`"webhook":{"allow_cidrs":"10.77.0.0/16,fd12:3456::/48","delivery_enabled":false,"retry_delays":"2s,13m0s,7h0m0s","disable_after":61200000000000,"relink_interval":19000000000,"log_retention":2588400000000000,"max_per_workspace":29}`,
			`"outbound":{"allow_cidrs":"127.0.0.1/32"}`},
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

// loadDelivery loads a profile whose own file is file, under the environment
// every profile needs plus values.
func loadDelivery(profile, file string, values ...string) (Config, error) {
	return Load(Sources{Embedded: embedded(map[string]string{profile: file}), Environ: append([]string{
		"NERVE_ENV=" + profile, "NERVE_DATABASE__URL=postgres://test", "NERVE_AUTH__JWT__PRIVATE_KEY_FILE=/test/key",
	}, values...)})
}

// The delivery's keys (M8 P2c spec §2.3; M8 P2d spec §2.3) load from YAML and
// from the environment, each into its own field, in every profile:
// webhook.retry_delays is a list, a comma list in the environment (re-106
// o9), webhook.disable_after and webhook.relink_interval durations, and
// NERVE_WEBHOOK__DELIVERY_ENABLED=false turns delivery off in prod too (M8
// design §3.3, K15). The base is testBase, config.yaml's defaults.
func TestDeliveryKeysLoad(t *testing.T) {
	for _, tt := range []struct {
		name, file string
		env        []string
		change     func(*Config)
	}{
		{name: "defaults"},
		{name: "delivery off in YAML", file: "webhook:\n  delivery_enabled: false\n", change: func(c *Config) { c.Webhook.DeliveryEnabled = false }},
		{name: "delivery off in the environment", env: []string{"NERVE_WEBHOOK__DELIVERY_ENABLED=false"}, change: func(c *Config) { c.Webhook.DeliveryEnabled = false }},
		{name: "the environment turns delivery back on", file: "webhook:\n  delivery_enabled: false\n", env: []string{"NERVE_WEBHOOK__DELIVERY_ENABLED=true"}},
		{name: "retry delays in YAML", file: "webhook:\n  retry_delays: [2s, 3m, 4h]\n",
			change: func(c *Config) {
				c.Webhook.RetryDelays = []time.Duration{2 * time.Second, 3 * time.Minute, 4 * time.Hour}
			}},
		{name: "retry delays as a comma list", env: []string{"NERVE_WEBHOOK__RETRY_DELAYS=1s,2s"},
			change: func(c *Config) { c.Webhook.RetryDelays = []time.Duration{time.Second, 2 * time.Second} }},
		{name: "ten retry delays", env: []string{"NERVE_WEBHOOK__RETRY_DELAYS= 1s, 2s,3s,4s,5s,6s,7s,8s,9s,10s "}, change: func(c *Config) {
			c.Webhook.RetryDelays = nil
			for i := range 10 {
				c.Webhook.RetryDelays = append(c.Webhook.RetryDelays, time.Duration(i+1)*time.Second)
			}
		}},
		{name: "disable after", env: []string{"NERVE_WEBHOOK__DISABLE_AFTER=1s"}, change: func(c *Config) { c.Webhook.DisableAfter = time.Second }},
		{name: "disable after in YAML", file: "webhook:\n  disable_after: 720h\n", change: func(c *Config) { c.Webhook.DisableAfter = 720 * time.Hour }},
		{name: "relink interval", env: []string{"NERVE_WEBHOOK__RELINK_INTERVAL=1h"}, change: func(c *Config) { c.Webhook.RelinkInterval = time.Hour }},
		{name: "log retention", env: []string{"NERVE_WEBHOOK__LOG_RETENTION=1h"}, change: func(c *Config) { c.Webhook.LogRetention = time.Hour }},
		{name: "max per workspace", env: []string{"NERVE_WEBHOOK__MAX_PER_WORKSPACE=1000"}, change: func(c *Config) { c.Webhook.MaxPerWorkspace = 1000 }},
		{name: "webhook workers", env: []string{"NERVE_JOBS__WEBHOOK_WORKERS=1"}, change: func(c *Config) { c.Jobs.WebhookWorkers = 1 }},
		{name: "expire logs", env: []string{"NERVE_CLEANUP__EXPIRE_LOGS_INTERVAL=1s", "NERVE_CLEANUP__EXPIRE_LOGS_BATCH=10000", "NERVE_CLEANUP__EXPIRE_LOGS_BUDGET=2s"},
			change: func(c *Config) {
				c.Cleanup.ExpireLogsInterval, c.Cleanup.ExpireLogsBatch, c.Cleanup.ExpireLogsBudget = time.Second, 10000, 2*time.Second
			}},
	} {
		for _, profile := range []string{EnvDev, EnvTest, EnvProd} {
			t.Run(profile+"/"+tt.name, func(t *testing.T) {
				var want Config
				want.Webhook = WebhookConfig{DeliveryEnabled: true, RetryDelays: []time.Duration{time.Minute, 5 * time.Minute, 30 * time.Minute, 2 * time.Hour, 6 * time.Hour},
					DisableAfter: 24 * time.Hour, RelinkInterval: 10 * time.Second, LogRetention: 720 * time.Hour, MaxPerWorkspace: 20}
				want.Jobs.WebhookWorkers = 5
				want.Cleanup = CleanupConfig{PurgeAfter: 1440 * time.Hour, PurgeInterval: 24 * time.Hour, PurgeBatch: 1000, DeleteBatch: 1000, DeleteBudget: 45 * time.Second,
					ExpireLogsInterval: time.Hour, ExpireLogsBatch: 1000, ExpireLogsBudget: 30 * time.Second}
				if tt.change != nil {
					tt.change(&want)
				}
				cfg, err := loadDelivery(profile, tt.file, tt.env...)
				if err != nil {
					t.Fatal(err)
				}
				if !reflect.DeepEqual(cfg.Webhook, want.Webhook) || cfg.Jobs.WebhookWorkers != want.Jobs.WebhookWorkers || cfg.Cleanup != want.Cleanup {
					t.Fatalf("Load() webhook=%+v jobs.webhook_workers=%d cleanup=%+v; want %+v, %d, %+v",
						cfg.Webhook, cfg.Jobs.WebhookWorkers, cfg.Cleanup, want.Webhook, want.Jobs.WebhookWorkers, want.Cleanup)
				}
			})
		}
	}
}

// A malformed value of a delivery key fails the load, and the error names the
// key: an empty or malformed list, a delay under a second, an empty switch, a
// bare number for a duration, P2c's count of webhook.disable_after among them
// (M8 P2d spec §2.3).
func TestDeliveryKeysRefuseMalformedValues(t *testing.T) {
	for _, tt := range []struct {
		name, file string
		env        []string
		says       string
	}{
		{name: "retry delays emptied by the environment", env: []string{"NERVE_WEBHOOK__RETRY_DELAYS="}, says: "webhook.retry_delays: must list from 1 to 10 delays, got 0"},
		{name: "retry delays emptied in YAML", file: "webhook:\n  retry_delays: []\n", says: "webhook.retry_delays: must list from 1 to 10 delays, got 0"},
		{name: "malformed retry delay", env: []string{"NERVE_WEBHOOK__RETRY_DELAYS=1s,soon"}, says: "webhook.retry_delays"},
		{name: "bare number as a retry delay", file: "webhook:\n  retry_delays: [60]\n", says: "webhook.retry_delays"},
		{name: "retry delay under a second", env: []string{"NERVE_WEBHOOK__RETRY_DELAYS=1s,500ms"}, says: "webhook.retry_delays: entry 2 must be at least 1s, got 500ms"},
		{name: "empty switch", env: []string{"NERVE_WEBHOOK__DELIVERY_ENABLED="}, says: "webhook.delivery_enabled"},
		{name: "malformed switch", env: []string{"NERVE_WEBHOOK__DELIVERY_ENABLED=sometimes"}, says: "webhook.delivery_enabled"},
		{name: "a count as disable after", file: "webhook:\n  disable_after: 10\n", says: "webhook.disable_after"},
		{name: "a bare number as the relink interval", env: []string{"NERVE_WEBHOOK__RELINK_INTERVAL=10"}, says: "webhook.relink_interval"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			_, err := loadDelivery(EnvProd, tt.file, tt.env...)
			if err == nil || !strings.Contains(err.Error(), tt.says) {
				t.Fatalf("Load() error = %v; want it to say %q", err, tt.says)
			}
		})
	}
}

// Each delivery key is checked under its own name (M8 P2c spec §2.3; M8 P2d
// spec §2.3: webhook.disable_after from 1s to 720h, webhook.relink_interval
// from 1s to 1h): the bounds are refused one past and accepted at, and the
// refusal names this key alone.
func TestDeliveryKeysValidate(t *testing.T) {
	seconds := func(n int) []time.Duration { return slices.Repeat([]time.Duration{time.Second}, n) }
	for _, tt := range []struct {
		key, value string
		change     func(*Config)
		valid      bool
	}{
		{"jobs.webhook_workers", "0", func(c *Config) { c.Jobs.WebhookWorkers = 0 }, false},
		{"jobs.webhook_workers", "-1", func(c *Config) { c.Jobs.WebhookWorkers = -1 }, false},
		{"jobs.webhook_workers", "1", func(c *Config) { c.Jobs.WebhookWorkers = 1 }, true},
		{"webhook.delivery_enabled", "true", func(c *Config) { c.Webhook.DeliveryEnabled = true }, true},
		{"webhook.retry_delays", "none", func(c *Config) { c.Webhook.RetryDelays = nil }, false},
		{"webhook.retry_delays", "empty", func(c *Config) { c.Webhook.RetryDelays = []time.Duration{} }, false},
		{"webhook.retry_delays", "one", func(c *Config) { c.Webhook.RetryDelays = seconds(1) }, true},
		{"webhook.retry_delays", "ten", func(c *Config) { c.Webhook.RetryDelays = seconds(10) }, true},
		{"webhook.retry_delays", "eleven", func(c *Config) { c.Webhook.RetryDelays = seconds(11) }, false},
		{"webhook.retry_delays", "999ms", func(c *Config) { c.Webhook.RetryDelays = []time.Duration{time.Second, 999 * time.Millisecond} }, false},
		{"webhook.retry_delays", "0s", func(c *Config) { c.Webhook.RetryDelays = []time.Duration{0} }, false},
		{"webhook.retry_delays", "-1s", func(c *Config) { c.Webhook.RetryDelays = []time.Duration{-time.Second} }, false},
		{"webhook.disable_after", "0s", func(c *Config) { c.Webhook.DisableAfter = 0 }, false},
		{"webhook.disable_after", "999ms", func(c *Config) { c.Webhook.DisableAfter = 999 * time.Millisecond }, false},
		{"webhook.disable_after", "1s", func(c *Config) { c.Webhook.DisableAfter = time.Second }, true},
		{"webhook.disable_after", "720h", func(c *Config) { c.Webhook.DisableAfter = 720 * time.Hour }, true},
		{"webhook.disable_after", "720h1ns", func(c *Config) { c.Webhook.DisableAfter = 720*time.Hour + 1 }, false},
		{"webhook.relink_interval", "0s", func(c *Config) { c.Webhook.RelinkInterval = 0 }, false},
		{"webhook.relink_interval", "999ms", func(c *Config) { c.Webhook.RelinkInterval = 999 * time.Millisecond }, false},
		{"webhook.relink_interval", "1s", func(c *Config) { c.Webhook.RelinkInterval = time.Second }, true},
		{"webhook.relink_interval", "1h", func(c *Config) { c.Webhook.RelinkInterval = time.Hour }, true},
		{"webhook.relink_interval", "1h1ns", func(c *Config) { c.Webhook.RelinkInterval = time.Hour + 1 }, false},
		{"webhook.log_retention", "0s", func(c *Config) { c.Webhook.LogRetention = 0 }, false},
		{"webhook.log_retention", "1h-1ns", func(c *Config) { c.Webhook.LogRetention = time.Hour - time.Nanosecond }, false},
		{"webhook.log_retention", "1h", func(c *Config) { c.Webhook.LogRetention = time.Hour }, true},
		{"webhook.max_per_workspace", "0", func(c *Config) { c.Webhook.MaxPerWorkspace = 0 }, false},
		{"webhook.max_per_workspace", "-1", func(c *Config) { c.Webhook.MaxPerWorkspace = -1 }, false},
		{"webhook.max_per_workspace", "1", func(c *Config) { c.Webhook.MaxPerWorkspace = 1 }, true},
		{"webhook.max_per_workspace", "1000", func(c *Config) { c.Webhook.MaxPerWorkspace = 1000 }, true},
		{"webhook.max_per_workspace", "1001", func(c *Config) { c.Webhook.MaxPerWorkspace = 1001 }, false},
		{"cleanup.expire_logs_interval", "0s", func(c *Config) { c.Cleanup.ExpireLogsInterval = 0 }, false},
		{"cleanup.expire_logs_interval", "999ms", func(c *Config) { c.Cleanup.ExpireLogsInterval = 999 * time.Millisecond }, false},
		{"cleanup.expire_logs_interval", "1s", func(c *Config) { c.Cleanup.ExpireLogsInterval = time.Second }, true},
		{"cleanup.expire_logs_batch", "0", func(c *Config) { c.Cleanup.ExpireLogsBatch = 0 }, false},
		{"cleanup.expire_logs_batch", "1", func(c *Config) { c.Cleanup.ExpireLogsBatch = 1 }, true},
		{"cleanup.expire_logs_batch", "10000", func(c *Config) { c.Cleanup.ExpireLogsBatch = 10000 }, true},
		{"cleanup.expire_logs_batch", "10001", func(c *Config) { c.Cleanup.ExpireLogsBatch = 10001 }, false},
		{"cleanup.expire_logs_budget", "0s", func(c *Config) { c.Cleanup.ExpireLogsBudget = 0 }, false},
		{"cleanup.expire_logs_budget", "-1s", func(c *Config) { c.Cleanup.ExpireLogsBudget = -time.Second }, false},
		{"cleanup.expire_logs_budget", "4m", func(c *Config) { c.Cleanup.ExpireLogsBudget = 4 * time.Minute }, true},
		{"cleanup.expire_logs_budget", "4m0.000000001s", func(c *Config) { c.Cleanup.ExpireLogsBudget = 4*time.Minute + 1 }, false},
	} {
		t.Run(tt.key+"="+tt.value, func(t *testing.T) {
			cfg := validConfig()
			tt.change(&cfg)
			err := cfg.validate()
			if tt.valid {
				if err != nil {
					t.Fatal(err)
				}
				return
			}
			if err == nil || !strings.HasPrefix(err.Error(), tt.key+":") || strings.Contains(err.Error(), "\n") {
				t.Fatalf("invalid %s: got %v, want only this key rejected", tt.key, err)
			}
		})
	}
}

// The configuration log carries each delivery key from its own field,
// webhook.retry_delays as a comma list (M8 P2c spec §2.3), the durations as
// durations (M8 P2d spec §2.3); validConfig's values are each unlike the
// others.
func TestDeliveryKeysLogValue(t *testing.T) {
	var buf bytes.Buffer
	slog.New(slog.NewTextHandler(&buf, nil)).Info("configuration", "config", validConfig())
	for _, want := range []string{
		"config.webhook.delivery_enabled=false", "config.webhook.retry_delays=2s,13m0s,7h0m0s", "config.webhook.disable_after=17h0m0s",
		"config.webhook.relink_interval=19s",
		"config.webhook.log_retention=719h0m0s", "config.webhook.max_per_workspace=29", "config.jobs.webhook_workers=7",
		"config.cleanup.expire_logs_interval=47m0s", "config.cleanup.expire_logs_batch=971", "config.cleanup.expire_logs_budget=37s",
	} {
		if !strings.Contains(buf.String(), want+" ") {
			t.Errorf("log lacks %q: %s", want, buf.String())
		}
	}
}
