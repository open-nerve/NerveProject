package config

import (
	"strings"
	"testing"
	"time"
)

// intervals are the keys that say how often nerve runs a job by itself: the
// least and the most each takes (no most for 0), and its field.
var intervals = []struct {
	key         string
	least, most time.Duration
	field       func(*Config) *time.Duration
}{
	{"auth.session_cleanup_interval", time.Second, 0, func(c *Config) *time.Duration { return &c.Auth.SessionCleanupInterval }},
	{"cleanup.purge_interval", time.Second, 0, func(c *Config) *time.Duration { return &c.Cleanup.PurgeInterval }},
	{"cleanup.expire_logs_interval", time.Second, 0, func(c *Config) *time.Duration { return &c.Cleanup.ExpireLogsInterval }},
	{"files.cleanup_interval", time.Minute, 24 * time.Hour, func(c *Config) *time.Duration { return &c.Files.CleanupInterval }},
	{"issue.auto_archive_interval", time.Second, 0, func(c *Config) *time.Duration { return &c.Issue.AutoArchiveInterval }},
	{"issue.trim_versions_interval", time.Second, 0, func(c *Config) *time.Duration { return &c.Issue.TrimVersionsInterval }},
	{"planning.freeze_interval", time.Second, 0, func(c *Config) *time.Duration { return &c.Planning.FreezeInterval }},
	{"webhook.relink_interval", time.Second, time.Hour, func(c *Config) *time.Duration { return &c.Webhook.RelinkInterval }},
}

// Each interval is refused past its bounds, under its own key, before River
// starts, which takes less than a second without a word and then does not keep
// to it; it is taken at them, and its variable sets it.
func TestIntervals(t *testing.T) {
	for _, tt := range intervals {
		t.Run(tt.key, func(t *testing.T) {
			values := map[time.Duration]bool{-time.Second: false, 0: false, tt.least - time.Nanosecond: false, tt.least: true}
			if tt.most > 0 {
				values[tt.most], values[tt.most+time.Nanosecond] = true, false
			} else {
				values[8760*time.Hour] = true
			}
			for value, taken := range values {
				cfg := validConfig()
				*tt.field(&cfg) = value
				err := cfg.validate()
				if taken && err != nil || !taken && (err == nil || !strings.Contains(err.Error(), tt.key+": must be ") || strings.Count(err.Error(), ": must be ") != 1) {
					t.Errorf("%s: %v; want it taken: %v, and refused under this key alone", value, err, taken)
				}
			}
			want := tt.least + 6*time.Second
			variable := "NERVE_" + strings.ToUpper(strings.ReplaceAll(tt.key, ".", "__"))
			cfg, err := Load(Sources{Embedded: embedded(map[string]string{"dev": ""}), Environ: []string{"NERVE_DATABASE__URL=postgres://test", variable + "=" + want.String()}})
			if err != nil || *tt.field(&cfg) != want {
				t.Errorf("%s=%s sets %s, %v", variable, want, *tt.field(&cfg), err)
			}
		})
	}
}
