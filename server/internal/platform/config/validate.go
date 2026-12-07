package config

import (
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net"
	"net/netip"
	"time"
)

// webRefreshTimeout is how long the web client waits for a refresh (M2 design
// 7.1). The server must have finished a refresh before that: committed,
// rolled back, or given up on its COMMIT (3.5).
const webRefreshTimeout = 8 * time.Second

// validate reports every invalid key at once, one "key: problem" line each.
func (c Config) validate() error {
	var errs []error
	fail := func(key, format string, args ...any) {
		errs = append(errs, fmt.Errorf("%s: "+format, append([]any{key}, args...)...))
	}

	if _, _, err := net.SplitHostPort(c.Server.Addr); err != nil {
		fail("server.addr", "must be host:port, e.g. \":8080\", got %q", c.Server.Addr)
	}
	switch {
	case c.Server.ReadHeaderTimeout <= 0:
		fail("server.read_header_timeout", "must be positive, got %s", c.Server.ReadHeaderTimeout)
	case c.Server.ReadTimeout > 0 && c.Server.ReadHeaderTimeout > c.Server.ReadTimeout:
		// read_timeout is the budget for the whole request: a longer header limit
		// would let the headers alone outlast it and leave the body no time.
		fail("server.read_header_timeout", "must not exceed server.read_timeout (%s), got %s", c.Server.ReadTimeout, c.Server.ReadHeaderTimeout)
	}
	if c.Server.ReadTimeout <= 0 {
		fail("server.read_timeout", "must be positive, got %s", c.Server.ReadTimeout)
	}
	if c.Server.WriteTimeout <= 0 {
		fail("server.write_timeout", "must be positive, got %s", c.Server.WriteTimeout)
	}
	if c.Server.ShutdownTimeout <= 0 {
		fail("server.shutdown_timeout", "must be positive, got %s", c.Server.ShutdownTimeout)
	}
	switch {
	case c.Server.RequestTimeout <= 0:
		fail("server.request_timeout", "must be positive, got %s", c.Server.RequestTimeout)
	case c.Server.WriteTimeout > 0 && c.Server.RequestTimeout >= c.Server.WriteTimeout:
		// A request that runs into its deadline still has to write its error
		// response before write_timeout cuts the connection.
		fail("server.request_timeout", "must be less than server.write_timeout (%s), got %s", c.Server.WriteTimeout, c.Server.RequestTimeout)
	}
	if c.Server.MaxBodyBytes < 1 {
		fail("server.max_body_bytes", "must be at least 1, got %d", c.Server.MaxBodyBytes)
	}
	for _, p := range c.Server.TrustedProxies {
		switch {
		case p.Bits() == 0:
			// Every client would be a trusted proxy and could write its own
			// address into X-Forwarded-For (M2 design 3.10).
			fail("server.trusted_proxies", "%s trusts every address, so any client could choose its own IP; list only your proxies' addresses", p)
		case p.Addr().Is4In6():
			// Client addresses are compared unmapped (M2 design 3.10), so such a
			// prefix would silently match nothing.
			fail("server.trusted_proxies", "%s is an IPv4-mapped IPv6 prefix, which no address matches: write the IPv4 prefix", p)
		}
	}
	if c.Database.URL == "" {
		fail("database.url", "is required")
	}
	if c.Database.MaxConns < 1 {
		fail("database.max_conns", "must be at least 1, got %d", c.Database.MaxConns)
	}
	if c.Database.CommitTimeout <= 0 {
		fail("database.commit_timeout", "must be positive, got %s", c.Database.CommitTimeout)
	}
	if c.Env != EnvTest && c.Clock.Offset != 0 {
		fail("clock.offset", "must be zero outside test, got %s", c.Clock.Offset)
	}
	if c.Env != EnvTest && len(c.Outbound.AllowCIDRs) != 0 {
		fail("outbound.allow_cidrs", "must be empty outside test")
	}
	for i, value := range c.Outbound.AllowCIDRs {
		if _, err := netip.ParsePrefix(value); err != nil {
			fail("outbound.allow_cidrs", "entry %d must be a CIDR prefix", i+1)
		}
	}
	c.Webhook.validate(fail)
	c.Auth.validate(c.Env, fail)
	switch {
	case c.Auth.RefreshDeadline <= 0:
		fail("auth.refresh_deadline", "must be positive, got %s", c.Auth.RefreshDeadline)
	// Subtract only after checking one positive term against the budget;
	// adding two valid durations could wrap and admit an excessive timeout.
	case c.Auth.RefreshDeadline >= webRefreshTimeout || c.Database.CommitTimeout >= webRefreshTimeout-c.Auth.RefreshDeadline:
		fail("auth.refresh_deadline", "plus database.commit_timeout (%s) must be less than %s, the web client's refresh timeout, got %s",
			c.Database.CommitTimeout, webRefreshTimeout, c.Auth.RefreshDeadline)
	}
	c.RateLimit.validate(fail)
	c.Cleanup.validate(fail)
	c.Issue.validate(c.Server.RequestTimeout, fail)
	c.Planning.validate(fail)
	c.Notification.validate(fail)
	c.Navigation.validate(fail)
	if c.Jobs.ShutdownTimeout <= 0 {
		fail("jobs.shutdown_timeout", "must be positive, got %s", c.Jobs.ShutdownTimeout)
	}
	if c.Jobs.DefaultWorkers < 1 {
		fail("jobs.default_workers", "must be at least 1, got %d", c.Jobs.DefaultWorkers)
	}
	if c.Jobs.PeriodicWorkers < 1 {
		fail("jobs.periodic_workers", "must be at least 1, got %d", c.Jobs.PeriodicWorkers)
	}
	if c.Jobs.WebhookWorkers < 1 {
		fail("jobs.webhook_workers", "must be at least 1, got %d", c.Jobs.WebhookWorkers)
	}
	c.Files.validate(fail)
	var level slog.Level
	if err := level.UnmarshalText([]byte(c.Log.Level)); err != nil {
		fail("log.level", "must be one of debug, info, warn, error, got %q", c.Log.Level)
	}
	if c.Log.Format != "text" && c.Log.Format != "json" {
		fail("log.format", "must be text or json, got %q", c.Log.Format)
	}
	return errors.Join(errs...)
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
// the bounds of M8 P2c spec §2.3.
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
	if w.DisableAfter < 1 {
		fail("webhook.disable_after", "must be at least 1, got %d", w.DisableAfter)
	}
	if w.LogRetention < time.Hour {
		fail("webhook.log_retention", "must be at least 1h, got %s", w.LogRetention)
	}
	if w.MaxPerWorkspace < 1 || w.MaxPerWorkspace > 1000 {
		fail("webhook.max_per_workspace", "must be from 1 to 1000, got %d", w.MaxPerWorkspace)
	}
}

func (a AuthConfig) validate(env string, fail func(key, format string, args ...any)) {
	if a.AccessTokenTTL <= 0 {
		fail("auth.access_token_ttl", "must be positive, got %s", a.AccessTokenTTL)
	}
	switch {
	case a.SessionTTL <= 0:
		fail("auth.session_ttl", "must be positive, got %s", a.SessionTTL)
	case a.SessionTTL <= a.AccessTokenTTL:
		fail("auth.session_ttl", "must be longer than auth.access_token_ttl (%s), got %s", a.AccessTokenTTL, a.SessionTTL)
	}
	if a.SessionCleanupInterval < time.Second {
		// River's documentation says a periodic interval should never be
		// less than one second, but River does not enforce it; this does.
		fail("auth.session_cleanup_interval", "must be at least 1s, got %s", a.SessionCleanupInterval)
	}
	if env == EnvProd && a.JWT.PrivateKeyFile == "" {
		// The file itself is read when nerve starts (bootstrap), not here.
		fail("auth.jwt.private_key_file", "is required in prod: a PKCS#8 PEM Ed25519 private key, e.g. from openssl genpkey -algorithm ed25519")
	}
	p := a.Password
	// golang.org/x/crypto/argon2 panics below one iteration or one lane, and
	// silently raises memory below 8 KiB per lane: reject those instead.
	if p.Argon2Iterations < 1 {
		fail("auth.password.argon2_iterations", "must be at least 1, got %d", p.Argon2Iterations)
	}
	if p.Argon2Parallelism < 1 {
		fail("auth.password.argon2_parallelism", "must be at least 1, got %d", p.Argon2Parallelism)
	}
	if minMemory := 8 * uint32(p.Argon2Parallelism); p.Argon2MemoryKiB < max(minMemory, 8) {
		fail("auth.password.argon2_memory_kib", "must be at least 8 per lane (%d), got %d", max(minMemory, 8), p.Argon2MemoryKiB)
	}
	if p.MaxConcurrentHashes < 1 {
		fail("auth.password.max_concurrent_hashes", "must be at least 1, got %d", p.MaxConcurrentHashes)
	}
	if p.MaxWait <= 0 {
		fail("auth.password.max_wait", "must be positive, got %s", p.MaxWait)
	}
}

func (c CleanupConfig) validate(fail func(key, format string, args ...any)) {
	if c.PurgeAfter <= 0 {
		fail("cleanup.purge_after", "must be positive, got %s", c.PurgeAfter)
	}
	if c.PurgeInterval < time.Second {
		fail("cleanup.purge_interval", "must be at least 1s, got %s", c.PurgeInterval)
	}
	if c.PurgeBatch < 1 || c.PurgeBatch > math.MaxInt32 {
		fail("cleanup.purge_batch", "must be from 1 to 2147483647, got %d", c.PurgeBatch)
	}
	if c.ExpireLogsInterval < time.Second {
		fail("cleanup.expire_logs_interval", "must be at least 1s, got %s", c.ExpireLogsInterval)
	}
	if c.ExpireLogsBatch < 1 || c.ExpireLogsBatch > 10000 {
		fail("cleanup.expire_logs_batch", "must be from 1 to 10000, got %d", c.ExpireLogsBatch)
	}
	// The job's timeout is the budget plus 5s (M8 P2c spec §2.7).
	if c.ExpireLogsBudget <= 0 || c.ExpireLogsBudget > math.MaxInt64-5*time.Second {
		fail("cleanup.expire_logs_budget", "must be positive and leave 5s before duration overflow, got %s", c.ExpireLogsBudget)
	}
}

func (p PlanningConfig) validate(fail func(key, format string, args ...any)) {
	if p.DeleteBatch < 1 || p.DeleteBatch > math.MaxInt32 {
		fail("planning.delete_batch", "must be from 1 to 2147483647, got %d", p.DeleteBatch)
	}
	if p.DeleteBudget <= 0 || p.DeleteBudget > math.MaxInt64-5*time.Second {
		fail("planning.delete_budget", "must be positive and leave 5s before duration overflow, got %s", p.DeleteBudget)
	}
	if p.FreezeInterval < time.Second {
		fail("planning.freeze_interval", "must be at least 1s, got %s", p.FreezeInterval)
	}
}

func (n NotificationConfig) validate(fail func(key, format string, args ...any)) {
	if n.DeleteBatch < 1 || n.DeleteBatch > math.MaxInt32 {
		fail("notification.delete_batch", "must be from 1 to 2147483647, got %d", n.DeleteBatch)
	}
	if n.DeleteBudget <= 0 || n.DeleteBudget > math.MaxInt64-5*time.Second {
		fail("notification.delete_budget", "must be positive and leave 5s before duration overflow, got %s", n.DeleteBudget)
	}
}

func (n NavigationConfig) validate(fail func(key, format string, args ...any)) {
	if n.DeleteBatch < 1 || n.DeleteBatch > math.MaxInt32 {
		fail("navigation.delete_batch", "must be from 1 to 2147483647, got %d", n.DeleteBatch)
	}
	if n.DeleteBudget <= 0 || n.DeleteBudget > math.MaxInt64-5*time.Second {
		fail("navigation.delete_budget", "must be positive and leave 5s before duration overflow, got %s", n.DeleteBudget)
	}
}

func (i IssueConfig) validate(requestTimeout time.Duration, fail func(key, format string, args ...any)) {
	if i.TrimVersionsInterval < time.Second {
		fail("issue.trim_versions_interval", "must be at least 1s, got %s", i.TrimVersionsInterval)
	}
	if i.DeleteBatch < 1 || i.DeleteBatch > math.MaxInt32 {
		fail("issue.delete_batch", "must be from 1 to 2147483647, got %d", i.DeleteBatch)
	}
	if i.DeleteBudget <= 0 || i.DeleteBudget > math.MaxInt64-5*time.Second {
		fail("issue.delete_budget", "must be positive and leave 5s before duration overflow, got %s", i.DeleteBudget)
	}

	if i.AutoArchiveInterval < time.Second {
		fail("issue.auto_archive_interval", "must be at least 1s, got %s", i.AutoArchiveInterval)
	}
	g := i.WriteGate
	if g.PerProject < 1 {
		fail("issue.write_gate.per_project", "must be at least 1, got %d", g.PerProject)
	}
	if g.MaxWait <= 0 {
		fail("issue.write_gate.max_wait", "must be positive, got %s", g.MaxWait)
	}
	if g.MaxQueue < 0 {
		fail("issue.write_gate.max_queue", "must not be negative, got %d", g.MaxQueue)
	}
	switch {
	case i.WriteLockTimeout <= 0:
		fail("issue.write_lock_timeout", "must be positive, got %s", i.WriteLockTimeout)
	case requestTimeout > 0 && (i.WriteLockTimeout >= requestTimeout || g.MaxWait >= requestTimeout-i.WriteLockTimeout):
		// A write may wait up to max_wait at the gate and then up to its
		// lock timeout for a lock; one that waits both out must still
		// answer 503 before its request's deadline cancels it.
		// Compare the remaining budget instead of an overflowing sum.
		fail("issue.write_lock_timeout", "plus issue.write_gate.max_wait (%s) must be less than server.request_timeout (%s), got %s",
			g.MaxWait, requestTimeout, i.WriteLockTimeout)
	}
}

func (r RateLimitConfig) validate(fail func(key, format string, args ...any)) {
	if r.IPv6PrefixLen < 1 || r.IPv6PrefixLen > 128 {
		fail("ratelimit.ipv6_prefix_len", "must be from 1 to 128, got %d", r.IPv6PrefixLen)
	}
	for _, b := range []struct {
		name   string
		bucket BucketConfig
	}{
		{"anonymous", r.Anonymous},
		{"auth_failure", r.AuthFailure},
		{"authenticated", r.Authenticated},
		{"login_ip", r.LoginIP},
		{"login_ip_email", r.LoginIPEmail},
		{"register_ip", r.RegisterIP},
		{"password_user", r.PasswordUser},
	} {
		b.bucket.validate("ratelimit."+b.name, fail)
	}
}

func (b BucketConfig) validate(key string, fail func(key, format string, args ...any)) {
	if b.PerMinute < 1 {
		fail(key+".per_minute", "must be at least 1, got %d", b.PerMinute)
	}
	if b.Burst < 1 {
		fail(key+".burst", "must be at least 1, got %d", b.Burst)
	}
}
