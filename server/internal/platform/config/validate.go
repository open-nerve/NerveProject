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

// failFunc tells of an invalid key.
type failFunc = func(key, format string, args ...any)

// problems is every invalid key that checks tell of, one "key: problem" line
// each; nil without any.
func problems(checks ...func(failFunc)) error {
	var errs []error
	for _, check := range checks {
		check(func(key, format string, args ...any) {
			errs = append(errs, fmt.Errorf("%s: "+format, append([]any{key}, args...)...))
		})
	}
	return errors.Join(errs...)
}

// validate reports every invalid key at once.
func (c Config) validate() error { return problems(c.validateKeys) }

func (c Config) validateKeys(fail failFunc) {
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
	switch maxWait := c.Issue.WriteGate.MaxWait; {
	case c.Database.LockTimeout <= 0:
		fail("database.lock_timeout", "must be positive, got %s", c.Database.LockTimeout)
	case c.Server.RequestTimeout > 0 && (c.Database.LockTimeout >= c.Server.RequestTimeout || maxWait >= c.Server.RequestTimeout-c.Database.LockTimeout):
		// A write on a work item may wait up to max_wait at the gate and
		// then up to the lock timeout for a lock; one that waits both out
		// must still answer 503 before its request's deadline cancels it.
		// Compare the remaining budget instead of an overflowing sum.
		fail("database.lock_timeout", "plus issue.write_gate.max_wait (%s) must be less than server.request_timeout (%s), got %s",
			maxWait, c.Server.RequestTimeout, c.Database.LockTimeout)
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
	c.Audit.validate(fail)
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
	c.Issue.validate(fail)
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
	c.Instance.validate(fail)
	c.Files.validate(fail)
	var level slog.Level
	if err := level.UnmarshalText([]byte(c.Log.Level)); err != nil {
		fail("log.level", "must be one of debug, info, warn, error, got %q", c.Log.Level)
	}
	if c.Log.Format != "text" && c.Log.Format != "json" {
		fail("log.format", "must be text or json, got %q", c.Log.Format)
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

// maxJobBudget bounds the budget of a job that works in batches, after which a
// run gives its worker back and goes on later. A run may take its budget and 5s
// more. River takes back what a killed process left after five minutes (jobs'
// rescueAfter), or after what a run may take when that is longer: under this
// bound it never is.
const maxJobBudget = 4 * time.Minute

func validateJobBudget(key string, budget time.Duration, fail func(key, format string, args ...any)) {
	if budget <= 0 || budget > maxJobBudget {
		fail(key, "must be positive and at most %s, got %s", maxJobBudget, budget)
	}
}

// validateJobBatch bounds a batch by the int32 of its statement's LIMIT.
func validateJobBatch(key string, batch int, fail func(key, format string, args ...any)) {
	if batch < 1 || batch > math.MaxInt32 {
		fail(key, "must be from 1 to %d, got %d", math.MaxInt32, batch)
	}
}

// validateDeletion checks the two keys of the job that deletes the rows of a
// module's deleted projects.
func validateDeletion(module string, batch int, budget time.Duration, fail func(key, format string, args ...any)) {
	validateJobBatch(module+".delete_batch", batch, fail)
	validateJobBudget(module+".delete_budget", budget, fail)
}

// validate leaves purge_after to asset.New: the least it may be is the asset
// module's longest file address, which this package cannot see.
func (c CleanupConfig) validate(fail func(key, format string, args ...any)) {
	if c.PurgeInterval < time.Second {
		fail("cleanup.purge_interval", "must be at least 1s, got %s", c.PurgeInterval)
	}
	validateJobBatch("cleanup.purge_batch", c.PurgeBatch, fail)
	if c.ExpireLogsInterval < time.Second {
		fail("cleanup.expire_logs_interval", "must be at least 1s, got %s", c.ExpireLogsInterval)
	}
	if c.ExpireLogsBatch < 1 || c.ExpireLogsBatch > 10000 {
		fail("cleanup.expire_logs_batch", "must be from 1 to 10000, got %d", c.ExpireLogsBatch)
	}
	validateJobBudget("cleanup.expire_logs_budget", c.ExpireLogsBudget, fail)
}

func (p PlanningConfig) validate(fail func(key, format string, args ...any)) {
	validateDeletion("planning", p.DeleteBatch, p.DeleteBudget, fail)
	if p.FreezeInterval < time.Second {
		fail("planning.freeze_interval", "must be at least 1s, got %s", p.FreezeInterval)
	}
}

func (n NotificationConfig) validate(fail func(key, format string, args ...any)) {
	validateDeletion("notification", n.DeleteBatch, n.DeleteBudget, fail)
}

func (n NavigationConfig) validate(fail func(key, format string, args ...any)) {
	validateDeletion("navigation", n.DeleteBatch, n.DeleteBudget, fail)
}

func (i IssueConfig) validate(fail func(key, format string, args ...any)) {
	if i.TrimVersionsInterval < time.Second {
		fail("issue.trim_versions_interval", "must be at least 1s, got %s", i.TrimVersionsInterval)
	}
	validateDeletion("issue", i.DeleteBatch, i.DeleteBudget, fail)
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
