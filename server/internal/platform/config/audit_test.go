package config

import (
	"strings"
	"testing"
	"time"
)

// audit.retention, how long a call of the call log is kept (M8 P3a spec
// §2.7), loads from YAML and from the environment in every profile, the
// environment over YAML; the base is testBase, config.yaml's default, 720h.
func TestAuditRetentionLoads(t *testing.T) {
	for _, tt := range []struct {
		name, file string
		env        []string
		want       time.Duration
	}{
		{name: "default", want: 720 * time.Hour},
		{name: "YAML", file: "audit:\n  retention: 48h\n", want: 48 * time.Hour},
		{name: "environment", env: []string{"NERVE_AUDIT__RETENTION=1h"}, want: time.Hour},
		{name: "the environment over YAML", file: "audit:\n  retention: 48h\n", env: []string{"NERVE_AUDIT__RETENTION=2160h"}, want: 2160 * time.Hour},
	} {
		for _, profile := range []string{EnvDev, EnvTest, EnvProd} {
			t.Run(profile+"/"+tt.name, func(t *testing.T) {
				cfg, err := loadDelivery(profile, tt.file, tt.env...)
				if err != nil || cfg.Audit != (AuditConfig{Retention: tt.want}) {
					t.Fatalf("Load() audit = %+v, %v; want retention %s", cfg.Audit, err, tt.want)
				}
			})
		}
	}
}

// audit.retention is at least an hour, as webhook.log_retention: the bound
// is refused one under and accepted at, and the refusal names this key
// alone. A bare number is no duration.
func TestAuditRetentionValidates(t *testing.T) {
	for _, tt := range []struct {
		value     string
		retention time.Duration
		valid     bool
	}{
		{"0s", 0, false},
		{"-1h", -time.Hour, false},
		{"1h-1ns", time.Hour - time.Nanosecond, false},
		{"1h", time.Hour, true},
		{"720h", 720 * time.Hour, true},
	} {
		t.Run("audit.retention="+tt.value, func(t *testing.T) {
			cfg := validConfig()
			cfg.Audit.Retention = tt.retention
			err := cfg.validate()
			if tt.valid {
				if err != nil {
					t.Fatal(err)
				}
				return
			}
			if want := "audit.retention: must be at least 1h, got " + tt.retention.String(); err == nil || err.Error() != want {
				t.Fatalf("invalid audit.retention: got %v, want only %q", err, want)
			}
		})
	}
	t.Run("a bare number", func(t *testing.T) {
		if _, err := loadDelivery(EnvProd, "", "NERVE_AUDIT__RETENTION=720"); err == nil || !strings.Contains(err.Error(), "audit.retention") {
			t.Fatalf("Load() error = %v; want it to name audit.retention", err)
		}
	})
}
