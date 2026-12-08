package config

import "time"

// AuditConfig configures the call log, each account's authenticated writes
// with their client's address and user agent (M8 design 3.8, M8 P3a spec
// §2.7).
type AuditConfig struct {
	// Retention is how long a call's row is kept: cleanup.expire_logs
	// deletes it after, by the business clock.
	Retention time.Duration `koanf:"retention"`
}

// validate checks audit.retention: at least an hour, as
// webhook.log_retention.
func (a AuditConfig) validate(fail func(key, format string, args ...any)) {
	if a.Retention < time.Hour {
		fail("audit.retention", "must be at least 1h, got %s", a.Retention)
	}
}
