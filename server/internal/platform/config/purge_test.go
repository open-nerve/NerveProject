package config

import (
	"bytes"
	"log/slog"
	"math"
	"strings"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/configs"
)

// Missing defaults, a key wired to another field, or an unchecked boundary
// must fail before housekeeping can start.
func TestPurgeConfiguration(t *testing.T) {
	load := func(t *testing.T, env ...string) Config {
		t.Helper()
		cfg, err := Load(Sources{Embedded: configs.FS(), Environ: append([]string{"NERVE_ENV=prod", "NERVE_DATABASE__URL=postgres://test", "NERVE_AUTH__JWT__PRIVATE_KEY_FILE=/test/key"}, env...)})
		if err != nil {
			t.Fatal(err)
		}
		return cfg
	}
	t.Run("defaults", func(t *testing.T) {
		cfg := load(t)
		if cfg.Cleanup != (CleanupConfig{PurgeAfter: 1440 * time.Hour, PurgeInterval: 24 * time.Hour, PurgeBatch: 1000, ExpireLogsInterval: time.Hour, ExpireLogsBatch: 1000, ExpireLogsBudget: 30 * time.Second}) || cfg.Issue.TrimVersionsInterval != 24*time.Hour || cfg.Issue.DeleteBatch != 1000 || cfg.Issue.DeleteBudget != 45*time.Second || cfg.Planning != (PlanningConfig{DeleteBatch: 1000, DeleteBudget: 45 * time.Second, FreezeInterval: time.Hour}) ||
			cfg.Notification != (NotificationConfig{DeleteBatch: 1000, DeleteBudget: 45 * time.Second}) || cfg.Navigation != (NavigationConfig{DeleteBatch: 1000, DeleteBudget: 45 * time.Second}) {
			t.Fatalf("defaults: cleanup=%+v issue=%+v planning=%+v notification=%+v navigation=%+v", cfg.Cleanup, cfg.Issue, cfg.Planning, cfg.Notification, cfg.Navigation)
		}
	})
	t.Run("test profile", func(t *testing.T) {
		cfg := load(t, "NERVE_ENV=test")
		if cfg.Cleanup != (CleanupConfig{PurgeAfter: 1440 * time.Hour, PurgeInterval: 2 * time.Second, PurgeBatch: 1000, ExpireLogsInterval: 2 * time.Second, ExpireLogsBatch: 1000, ExpireLogsBudget: 30 * time.Second}) || cfg.Issue.TrimVersionsInterval != 2*time.Second || cfg.Issue.DeleteBatch != 1000 || cfg.Issue.DeleteBudget != 45*time.Second || cfg.Planning != (PlanningConfig{DeleteBatch: 1000, DeleteBudget: 45 * time.Second, FreezeInterval: 2 * time.Second}) ||
			cfg.Notification != (NotificationConfig{DeleteBatch: 1000, DeleteBudget: 45 * time.Second}) || cfg.Navigation != (NavigationConfig{DeleteBatch: 1000, DeleteBudget: 45 * time.Second}) {
			t.Fatalf("test profile: cleanup=%+v issue=%+v planning=%+v notification=%+v navigation=%+v", cfg.Cleanup, cfg.Issue, cfg.Planning, cfg.Notification, cfg.Navigation)
		}
	})
	t.Run("environment and logs", func(t *testing.T) {
		cfg := load(t, "NERVE_CLEANUP__PURGE_AFTER=1450h", "NERVE_CLEANUP__PURGE_INTERVAL=25h", "NERVE_CLEANUP__PURGE_BATCH=71", "NERVE_ISSUE__TRIM_VERSIONS_INTERVAL=26h", "NERVE_ISSUE__DELETE_BATCH=73", "NERVE_ISSUE__DELETE_BUDGET=47s", "NERVE_PLANNING__DELETE_BATCH=79", "NERVE_PLANNING__DELETE_BUDGET=49s", "NERVE_NOTIFICATION__DELETE_BATCH=83", "NERVE_NOTIFICATION__DELETE_BUDGET=51s",
			"NERVE_NAVIGATION__DELETE_BATCH=89", "NERVE_NAVIGATION__DELETE_BUDGET=53s")
		if cfg.Cleanup != (CleanupConfig{PurgeAfter: 1450 * time.Hour, PurgeInterval: 25 * time.Hour, PurgeBatch: 71, ExpireLogsInterval: time.Hour, ExpireLogsBatch: 1000, ExpireLogsBudget: 30 * time.Second}) || cfg.Issue.TrimVersionsInterval != 26*time.Hour || cfg.Issue.DeleteBatch != 73 || cfg.Issue.DeleteBudget != 47*time.Second || cfg.Planning != (PlanningConfig{DeleteBatch: 79, DeleteBudget: 49 * time.Second, FreezeInterval: time.Hour}) ||
			cfg.Notification != (NotificationConfig{DeleteBatch: 83, DeleteBudget: 51 * time.Second}) || cfg.Navigation != (NavigationConfig{DeleteBatch: 89, DeleteBudget: 53 * time.Second}) {
			t.Fatalf("environment: cleanup=%+v issue=%+v planning=%+v notification=%+v navigation=%+v", cfg.Cleanup, cfg.Issue, cfg.Planning, cfg.Notification, cfg.Navigation)
		}
		var buf bytes.Buffer
		slog.New(slog.NewTextHandler(&buf, nil)).Info("configuration", "config", cfg)
		for _, want := range []string{"config.cleanup.purge_after=1450h0m0s", "config.cleanup.purge_interval=25h0m0s", "config.cleanup.purge_batch=71", "config.issue.trim_versions_interval=26h0m0s", "config.issue.delete_batch=73", "config.issue.delete_budget=47s", "config.planning.delete_batch=79", "config.planning.delete_budget=49s", "config.notification.delete_batch=83", "config.notification.delete_budget=51s",
			"config.navigation.delete_batch=89", "config.navigation.delete_budget=53s"} {
			if !strings.Contains(buf.String(), want+" ") {
				t.Errorf("log lacks %q: %s", want, buf.String())
			}
		}
	})
	for _, tt := range []struct {
		key    string
		change func(*Config)
		valid  bool
	}{
		{"cleanup.purge_after", func(c *Config) { c.Cleanup.PurgeAfter = 0 }, false},
		{"cleanup.purge_after", func(c *Config) { c.Cleanup.PurgeAfter = -time.Second }, false},
		{"cleanup.purge_interval", func(c *Config) { c.Cleanup.PurgeInterval = 999 * time.Millisecond }, false},
		{"cleanup.purge_interval", func(c *Config) { c.Cleanup.PurgeInterval = time.Second }, true},
		{"cleanup.purge_batch", func(c *Config) { c.Cleanup.PurgeBatch = 0 }, false},
		{"cleanup.purge_batch", func(c *Config) { c.Cleanup.PurgeBatch = 2147483648 }, false},
		{"cleanup.purge_batch", func(c *Config) { c.Cleanup.PurgeBatch = 1 }, true},
		{"cleanup.purge_batch", func(c *Config) { c.Cleanup.PurgeBatch = 2147483647 }, true},
		{"issue.trim_versions_interval", func(c *Config) { c.Issue.TrimVersionsInterval = 999 * time.Millisecond }, false},
		{"issue.trim_versions_interval", func(c *Config) { c.Issue.TrimVersionsInterval = time.Second }, true},
		{"issue.delete_batch", func(c *Config) { c.Issue.DeleteBatch = 0 }, false},
		{"issue.delete_batch", func(c *Config) { c.Issue.DeleteBatch = 2147483648 }, false},
		{"issue.delete_batch", func(c *Config) { c.Issue.DeleteBatch = 1 }, true},
		{"issue.delete_batch", func(c *Config) { c.Issue.DeleteBatch = 2147483647 }, true},
		{"issue.delete_budget", func(c *Config) { c.Issue.DeleteBudget = 0 }, false},
		{"issue.delete_budget", func(c *Config) { c.Issue.DeleteBudget = -time.Second }, false},
		{"issue.delete_budget", func(c *Config) { c.Issue.DeleteBudget = math.MaxInt64 }, false},
		{"issue.delete_budget", func(c *Config) { c.Issue.DeleteBudget = math.MaxInt64 - 5*time.Second }, true},
		{"planning.delete_batch", func(c *Config) { c.Planning.DeleteBatch = 0 }, false},
		{"planning.delete_batch", func(c *Config) { c.Planning.DeleteBatch = 2147483648 }, false},
		{"planning.delete_batch", func(c *Config) { c.Planning.DeleteBatch = 1 }, true},
		{"planning.delete_batch", func(c *Config) { c.Planning.DeleteBatch = 2147483647 }, true},
		{"planning.delete_budget", func(c *Config) { c.Planning.DeleteBudget = 0 }, false},
		{"planning.delete_budget", func(c *Config) { c.Planning.DeleteBudget = -time.Second }, false},
		{"planning.delete_budget", func(c *Config) { c.Planning.DeleteBudget = math.MaxInt64 }, false},
		{"planning.delete_budget", func(c *Config) { c.Planning.DeleteBudget = math.MaxInt64 - 5*time.Second }, true},
		{"notification.delete_batch", func(c *Config) { c.Notification.DeleteBatch = 0 }, false},
		{"notification.delete_batch", func(c *Config) { c.Notification.DeleteBatch = 2147483648 }, false},
		{"notification.delete_batch", func(c *Config) { c.Notification.DeleteBatch = 1 }, true},
		{"notification.delete_batch", func(c *Config) { c.Notification.DeleteBatch = 2147483647 }, true},
		{"notification.delete_budget", func(c *Config) { c.Notification.DeleteBudget = 0 }, false},
		{"notification.delete_budget", func(c *Config) { c.Notification.DeleteBudget = -time.Second }, false},
		{"notification.delete_budget", func(c *Config) { c.Notification.DeleteBudget = math.MaxInt64 }, false},
		{"notification.delete_budget", func(c *Config) { c.Notification.DeleteBudget = math.MaxInt64 - 5*time.Second }, true},
		{"navigation.delete_batch", func(c *Config) { c.Navigation.DeleteBatch = 0 }, false},
		{"navigation.delete_batch", func(c *Config) { c.Navigation.DeleteBatch = 2147483648 }, false},
		{"navigation.delete_batch", func(c *Config) { c.Navigation.DeleteBatch = 1 }, true},
		{"navigation.delete_batch", func(c *Config) { c.Navigation.DeleteBatch = 2147483647 }, true},
		{"navigation.delete_budget", func(c *Config) { c.Navigation.DeleteBudget = 0 }, false},
		{"navigation.delete_budget", func(c *Config) { c.Navigation.DeleteBudget = -time.Second }, false},
		{"navigation.delete_budget", func(c *Config) { c.Navigation.DeleteBudget = math.MaxInt64 }, false},
		{"navigation.delete_budget", func(c *Config) { c.Navigation.DeleteBudget = math.MaxInt64 - 5*time.Second }, true},
	} {
		t.Run(tt.key, func(t *testing.T) {
			cfg := load(t)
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
