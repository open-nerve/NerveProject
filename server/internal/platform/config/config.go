// Package config loads, validates and describes nerve's configuration.
package config

import (
	"log/slog"
	"net/netip"
	"strings"
	"time"
)

// Profiles, selected with NERVE_ENV.
const (
	EnvDev  = "dev"
	EnvTest = "test"
	EnvProd = "prod"
)

// Config is the effective configuration of a nerve process.
type Config struct {
	// Env is the profile the configuration was loaded for. It comes from
	// NERVE_ENV and is not a configuration key.
	Env          string             `koanf:"-"`
	Server       ServerConfig       `koanf:"server"`
	Database     DatabaseConfig     `koanf:"database"`
	Auth         AuthConfig         `koanf:"auth"`
	RateLimit    RateLimitConfig    `koanf:"ratelimit"`
	Clock        ClockConfig        `koanf:"clock"`
	Outbound     OutboundConfig     `koanf:"outbound"`
	Webhook      WebhookConfig      `koanf:"webhook"`
	Jobs         JobsConfig         `koanf:"jobs"`
	Workspace    WorkspaceConfig    `koanf:"workspace"`
	Issue        IssueConfig        `koanf:"issue"`
	Planning     PlanningConfig     `koanf:"planning"`
	Notification NotificationConfig `koanf:"notification"`
	Navigation   NavigationConfig   `koanf:"navigation"`
	Cleanup      CleanupConfig      `koanf:"cleanup"`
	Files        FilesConfig        `koanf:"files"`
	Log          LogConfig          `koanf:"log"`
}

// ServerConfig configures the HTTP server. The timeouts bound the reads and
// writes on a connection: reading the request headers, reading the whole
// request (headers and body), and writing the response; idle keep-alive
// connections have a fixed timeout in httpserver. RequestTimeout bounds each
// API request's context, which write_timeout does not cancel.
type ServerConfig struct {
	Addr              string        `koanf:"addr"`
	ReadHeaderTimeout time.Duration `koanf:"read_header_timeout"`
	ReadTimeout       time.Duration `koanf:"read_timeout"`
	WriteTimeout      time.Duration `koanf:"write_timeout"`
	ShutdownTimeout   time.Duration `koanf:"shutdown_timeout"`
	RequestTimeout    time.Duration `koanf:"request_timeout"`
	MaxBodyBytes      int64         `koanf:"max_body_bytes"`
	// AddrFile, when set, receives the address the server listens on once it
	// does, e.g. for addr ":0".
	AddrFile string `koanf:"addr_file"`
	// TrustedProxies are the reverse proxies whose X-Forwarded-For names the
	// client (M2 design 3.10). Empty: the client is the connection's peer.
	TrustedProxies []netip.Prefix `koanf:"trusted_proxies"`
}

// DatabaseConfig configures the PostgreSQL pool and schema migrations.
type DatabaseConfig struct {
	URL         string `koanf:"url"`
	MaxConns    int32  `koanf:"max_conns"`
	AutoMigrate bool   `koanf:"auto_migrate"`
	// CommitTimeout bounds COMMIT and ROLLBACK, which the request deadline
	// does not cancel.
	CommitTimeout time.Duration `koanf:"commit_timeout"`
}

// AuthConfig configures accounts and credentials (M2 design 6.5).
type AuthConfig struct {
	SignupEnabled  bool          `koanf:"signup_enabled"`
	AccessTokenTTL time.Duration `koanf:"access_token_ttl"`
	SessionTTL     time.Duration `koanf:"session_ttl"`
	// RefreshDeadline bounds the statements of a refresh or a logout; with
	// database.commit_timeout it must end before the web client gives up on
	// a refresh (M2 design 3.5).
	RefreshDeadline time.Duration `koanf:"refresh_deadline"`
	// SessionCleanupInterval is how often the periodic job deletes the
	// expired sessions (M2 design 3.15). River's documentation says a
	// periodic interval should never be less than one second, but River
	// does not enforce it; validate does.
	SessionCleanupInterval time.Duration  `koanf:"session_cleanup_interval"`
	JWT                    JWTConfig      `koanf:"jwt"`
	Password               PasswordConfig `koanf:"password"`
}

// JWTConfig locates the Ed25519 signing key.
type JWTConfig struct {
	// PrivateKeyFile is a PKCS#8 PEM Ed25519 private key. Required in prod;
	// empty elsewhere means an ephemeral key generated at startup.
	PrivateKeyFile string `koanf:"private_key_file"`
}

// PasswordConfig configures argon2id and how many hashes run at once.
type PasswordConfig struct {
	Argon2MemoryKiB     uint32        `koanf:"argon2_memory_kib"`
	Argon2Iterations    uint32        `koanf:"argon2_iterations"`
	Argon2Parallelism   uint8         `koanf:"argon2_parallelism"`
	MaxConcurrentHashes int           `koanf:"max_concurrent_hashes"`
	MaxWait             time.Duration `koanf:"max_wait"`
}

// RateLimitConfig sizes the rate-limit buckets (M2 design 3.10).
type RateLimitConfig struct {
	// IPv6PrefixLen is how much of an IPv6 client address the per-IP buckets
	// count by: a host usually holds a whole /64.
	IPv6PrefixLen int `koanf:"ipv6_prefix_len"`
	// Anonymous limits the public operations, by client IP.
	Anonymous BucketConfig `koanf:"anonymous"`
	// AuthFailure is the gate before authentication: requests whose token
	// fails, by client IP.
	AuthFailure BucketConfig `koanf:"auth_failure"`
	// Authenticated limits the operations that need a token, by credential.
	Authenticated BucketConfig `koanf:"authenticated"`
	// LoginIP and LoginIPEmail limit sign-in by client IP, and by client IP
	// and address; RegisterIP limits sign-up by client IP.
	LoginIP      BucketConfig `koanf:"login_ip"`
	LoginIPEmail BucketConfig `koanf:"login_ip_email"`
	RegisterIP   BucketConfig `koanf:"register_ip"`
	// PasswordUser limits the authenticated operations that verify a
	// password, by account: in M2, changing the password.
	PasswordUser BucketConfig `koanf:"password_user"`
}

// BucketConfig is a token bucket: it holds at most Burst units and gains
// PerMinute units a minute.
type BucketConfig struct {
	PerMinute int `koanf:"per_minute"`
	Burst     int `koanf:"burst"`
}

// LogValue renders the bucket as its two settings.
func (b BucketConfig) LogValue() slog.Value {
	return slog.GroupValue(slog.Int("per_minute", b.PerMinute), slog.Int("burst", b.Burst))
}

// ClockConfig shifts business time in the test profile only.
type ClockConfig struct {
	Offset time.Duration `koanf:"offset"`
}

// OutboundConfig permits explicit address ranges only in the test profile.
type OutboundConfig struct {
	AllowCIDRs []string `koanf:"allow_cidrs"`
}

// WebhookConfig configures webhooks. AllowCIDRs is their own allow list: the
// operator's receiver networks, off (empty) by default and settable in every
// profile (M8 design §3.5, §15 F (1)); link preview never reads it.
type WebhookConfig struct {
	AllowCIDRs []string `koanf:"allow_cidrs"`
	// DeliveryEnabled off: nothing is enqueued or sent (M8 design §3.3).
	DeliveryEnabled bool `koanf:"delivery_enabled"`
	// RetryDelays are the waits between a delivery's attempts.
	RetryDelays []time.Duration `koanf:"retry_delays"`
	// DisableAfter failed deliveries in a row disable the webhook.
	DisableAfter int `koanf:"disable_after"`
	// LogRetention is how long a delivery's log row is kept.
	LogRetention time.Duration `koanf:"log_retention"`
	// MaxPerWorkspace caps a workspace's webhooks not deleted (M8 P2c spec R23).
	MaxPerWorkspace int `koanf:"max_per_workspace"`
}

// JobsConfig configures the background jobs (M2 design 3.15).
type JobsConfig struct {
	DefaultWorkers  int `koanf:"default_workers"`
	PeriodicWorkers int `koanf:"periodic_workers"`
	// WebhookWorkers work the deliveries' own queue (M8 design §3.3).
	WebhookWorkers int `koanf:"webhook_workers"`
	// ShutdownTimeout is how long nerve waits at shutdown for the running
	// jobs, after the HTTP server has stopped; then their contexts are
	// cancelled.
	ShutdownTimeout time.Duration `koanf:"shutdown_timeout"`
}

// WorkspaceConfig configures workspaces. The instance API reports it to
// clients; while CreationEnabled is off, an authenticated, well-formed POST
// /api/v0/workspaces answers workspace.creation_disabled and `nerve
// workspaces create` still creates (M3 design 3.11).
type WorkspaceConfig struct {
	CreationEnabled bool `koanf:"creation_enabled"`
}

// CleanupConfig controls physical deletion of soft-deleted rows and old logs.
type CleanupConfig struct {
	PurgeAfter         time.Duration `koanf:"purge_after"`
	PurgeInterval      time.Duration `koanf:"purge_interval"`
	PurgeBatch         int           `koanf:"purge_batch"`
	ExpireLogsInterval time.Duration `koanf:"expire_logs_interval"`
	ExpireLogsBatch    int           `koanf:"expire_logs_batch"`
	ExpireLogsBudget   time.Duration `koanf:"expire_logs_budget"`
}

// IssueConfig configures work-item writes and maintenance.
type IssueConfig struct {
	TrimVersionsInterval time.Duration `koanf:"trim_versions_interval"`
	DeleteBatch          int           `koanf:"delete_batch"`
	DeleteBudget         time.Duration `koanf:"delete_budget"`
	// AutoArchiveInterval controls the periodic system archival scan.
	AutoArchiveInterval time.Duration `koanf:"auto_archive_interval"`
	// WriteGate bounds the writes on one project's work items that hold a
	// connection at once in this process.
	WriteGate WriteGateConfig `koanf:"write_gate"`
	// WriteLockTimeout bounds each wait of such a write's transaction for a
	// lock (lock_timeout): a write that waits longer answers 503
	// server_busy. It plus WriteGate.MaxWait is less than
	// server.request_timeout.
	WriteLockTimeout time.Duration `koanf:"write_lock_timeout"`
}

// PlanningConfig configures the cycles' and modules' maintenance: the
// asynchronous deletion of a deleted project's cycles soft-deletes at most
// DeleteBatch of them per transaction and runs for at most DeleteBudget
// before River snoozes it (M6 P1 spec 2.4); the periodic job that freezes
// the progress of the cycles that have ended runs when the server starts,
// then every FreezeInterval (M6 P4 spec 2.5).
type PlanningConfig struct {
	DeleteBatch    int           `koanf:"delete_batch"`
	DeleteBudget   time.Duration `koanf:"delete_budget"`
	FreezeInterval time.Duration `koanf:"freeze_interval"`
}

// NotificationConfig configures the notifications' maintenance: the
// asynchronous deletion of a deleted project's notifications, once its work
// items are deleted, soft-deletes at most DeleteBatch of them per
// transaction and runs for at most DeleteBudget before River snoozes it (M7
// P1b spec 2.8).
type NotificationConfig struct {
	DeleteBatch  int           `koanf:"delete_batch"`
	DeleteBudget time.Duration `koanf:"delete_budget"`
}

// NavigationConfig configures the saved views' maintenance: the
// asynchronous deletion of the views of a deleted project, or of a deleted
// workspace's own, soft-deletes at most DeleteBatch of them per transaction
// and runs for at most DeleteBudget before River snoozes it (M7 P3b spec
// 2.7).
type NavigationConfig struct {
	DeleteBatch  int           `koanf:"delete_batch"`
	DeleteBudget time.Duration `koanf:"delete_budget"`
}

// WriteGateConfig is the work items' write gate (platform/gate): at most
// PerProject writes on a project's work items hold a connection at once in
// this process, at most MaxQueue others wait for it, holding none, each at
// most MaxWait, a write across projects for their gates in all; a write
// beyond answers 503 server_busy.
type WriteGateConfig struct {
	PerProject int           `koanf:"per_project"`
	MaxWait    time.Duration `koanf:"max_wait"`
	MaxQueue   int           `koanf:"max_queue"`
}

// LogConfig configures the process logger.
type LogConfig struct {
	Level  string `koanf:"level"`  // debug, info, warn or error
	Format string `koanf:"format"` // text or json
}

// LogValue renders the configuration for logs with secrets masked, so the
// effective configuration can be logged at startup. Only the keys listed here
// reach the log; every *_file key logs whether it is set, never its path.
func (c Config) LogValue() slog.Value {
	proxies := make([]string, len(c.Server.TrustedProxies))
	for i, p := range c.Server.TrustedProxies {
		proxies[i] = p.String()
	}
	return slog.GroupValue(
		slog.String("env", c.Env),
		slog.Group("server",
			slog.String("addr", c.Server.Addr),
			slog.Duration("read_header_timeout", c.Server.ReadHeaderTimeout),
			slog.Duration("read_timeout", c.Server.ReadTimeout),
			slog.Duration("write_timeout", c.Server.WriteTimeout),
			slog.Duration("shutdown_timeout", c.Server.ShutdownTimeout),
			slog.Duration("request_timeout", c.Server.RequestTimeout),
			slog.Int64("max_body_bytes", c.Server.MaxBodyBytes),
			slog.Bool("addr_file_set", c.Server.AddrFile != ""),
			slog.String("trusted_proxies", strings.Join(proxies, ",")),
		),
		slog.Any("database", c.Database),
		slog.Group("auth",
			slog.Bool("signup_enabled", c.Auth.SignupEnabled),
			slog.Duration("access_token_ttl", c.Auth.AccessTokenTTL),
			slog.Duration("session_ttl", c.Auth.SessionTTL),
			slog.Duration("refresh_deadline", c.Auth.RefreshDeadline),
			slog.Duration("session_cleanup_interval", c.Auth.SessionCleanupInterval),
			slog.Group("jwt",
				slog.Bool("private_key_file_set", c.Auth.JWT.PrivateKeyFile != ""),
			),
			slog.Group("password",
				slog.Uint64("argon2_memory_kib", uint64(c.Auth.Password.Argon2MemoryKiB)),
				slog.Uint64("argon2_iterations", uint64(c.Auth.Password.Argon2Iterations)),
				slog.Uint64("argon2_parallelism", uint64(c.Auth.Password.Argon2Parallelism)),
				slog.Int("max_concurrent_hashes", c.Auth.Password.MaxConcurrentHashes),
				slog.Duration("max_wait", c.Auth.Password.MaxWait),
			),
		),
		slog.Group("ratelimit",
			slog.Int("ipv6_prefix_len", c.RateLimit.IPv6PrefixLen),
			slog.Any("anonymous", c.RateLimit.Anonymous),
			slog.Any("auth_failure", c.RateLimit.AuthFailure),
			slog.Any("authenticated", c.RateLimit.Authenticated),
			slog.Any("login_ip", c.RateLimit.LoginIP),
			slog.Any("login_ip_email", c.RateLimit.LoginIPEmail),
			slog.Any("register_ip", c.RateLimit.RegisterIP),
			slog.Any("password_user", c.RateLimit.PasswordUser),
		),
		slog.Group("clock", slog.Duration("offset", c.Clock.Offset)),
		slog.Group("outbound", slog.String("allow_cidrs", strings.Join(c.Outbound.AllowCIDRs, ","))),
		slog.Group("webhook",
			slog.String("allow_cidrs", strings.Join(c.Webhook.AllowCIDRs, ",")),
			slog.Bool("delivery_enabled", c.Webhook.DeliveryEnabled),
			slog.String("retry_delays", joinDurations(c.Webhook.RetryDelays)),
			slog.Int("disable_after", c.Webhook.DisableAfter),
			slog.Duration("log_retention", c.Webhook.LogRetention),
			slog.Int("max_per_workspace", c.Webhook.MaxPerWorkspace),
		),
		slog.Group("jobs",
			slog.Duration("shutdown_timeout", c.Jobs.ShutdownTimeout),
			slog.Int("default_workers", c.Jobs.DefaultWorkers),
			slog.Int("periodic_workers", c.Jobs.PeriodicWorkers),
			slog.Int("webhook_workers", c.Jobs.WebhookWorkers),
		),
		slog.Group("workspace",
			slog.Bool("creation_enabled", c.Workspace.CreationEnabled),
		),
		slog.Group("cleanup",
			slog.Duration("purge_after", c.Cleanup.PurgeAfter),
			slog.Duration("purge_interval", c.Cleanup.PurgeInterval),
			slog.Int("purge_batch", c.Cleanup.PurgeBatch),
			slog.Duration("expire_logs_interval", c.Cleanup.ExpireLogsInterval),
			slog.Int("expire_logs_batch", c.Cleanup.ExpireLogsBatch),
			slog.Duration("expire_logs_budget", c.Cleanup.ExpireLogsBudget),
		),
		slog.Group("issue",
			slog.Duration("trim_versions_interval", c.Issue.TrimVersionsInterval),
			slog.Int("delete_batch", c.Issue.DeleteBatch),
			slog.Duration("delete_budget", c.Issue.DeleteBudget),
			slog.Group("write_gate",
				slog.Int("per_project", c.Issue.WriteGate.PerProject),
				slog.Duration("max_wait", c.Issue.WriteGate.MaxWait),
				slog.Int("max_queue", c.Issue.WriteGate.MaxQueue),
			),
			slog.Duration("write_lock_timeout", c.Issue.WriteLockTimeout),
			slog.Duration("auto_archive_interval", c.Issue.AutoArchiveInterval),
		),
		slog.Group("planning",
			slog.Int("delete_batch", c.Planning.DeleteBatch),
			slog.Duration("delete_budget", c.Planning.DeleteBudget),
			slog.Duration("freeze_interval", c.Planning.FreezeInterval),
		),
		slog.Group("notification",
			slog.Int("delete_batch", c.Notification.DeleteBatch),
			slog.Duration("delete_budget", c.Notification.DeleteBudget),
		),
		slog.Group("navigation",
			slog.Int("delete_batch", c.Navigation.DeleteBatch),
			slog.Duration("delete_budget", c.Navigation.DeleteBudget),
		),
		slog.Any("files", c.Files),
		slog.Group("log",
			slog.String("level", c.Log.Level),
			slog.String("format", c.Log.Format),
		),
	)
}

// joinDurations writes durations as one comma list, e.g. "1m0s,5m0s".
func joinDurations(durations []time.Duration) string {
	texts := make([]string, len(durations))
	for i, d := range durations {
		texts[i] = d.String()
	}
	return strings.Join(texts, ",")
}

// redacted stands in for a secret in log output.
const redacted = "xxxxx"

// LogValue renders the database settings with the URL masked as a whole, so
// they are safe to log on their own too. pgx parses the URL with its own
// libpq-compatible grammar, which accepts forms that other parsers read
// differently, so masking only the password another parser finds could leak
// the rest; log the target from the parsed pool configuration instead.
func (d DatabaseConfig) LogValue() slog.Value {
	url := ""
	if d.URL != "" {
		url = redacted
	}
	return slog.GroupValue(
		slog.String("url", url),
		slog.Int("max_conns", int(d.MaxConns)),
		slog.Bool("auto_migrate", d.AutoMigrate),
		slog.Duration("commit_timeout", d.CommitTimeout),
	)
}
