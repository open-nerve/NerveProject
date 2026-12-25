package config

import (
	"net/netip"
	"reflect"
	"strings"
	"testing"
	"time"
)

func validConfig() Config {
	return Config{
		Env: EnvTest,
		Server: ServerConfig{
			Addr:              ":8080",
			ReadHeaderTimeout: 5 * time.Second,
			ReadTimeout:       30 * time.Second,
			WriteTimeout:      60 * time.Second,
			ShutdownTimeout:   20 * time.Second,
			RequestTimeout:    15 * time.Second,
			MaxBodyBytes:      1 << 20,
			TrustedProxies:    []netip.Prefix{netip.MustParsePrefix("10.0.0.0/8"), netip.MustParsePrefix("2001:db8::/32")},
		},
		Database: DatabaseConfig{URL: "postgres://nerve:secret@localhost:5432/nerve", MaxConns: 10, CommitTimeout: 2 * time.Second},
		Auth: AuthConfig{
			SignupEnabled:          true,
			AccessTokenTTL:         15 * time.Minute,
			SessionTTL:             720 * time.Hour,
			RefreshDeadline:        4 * time.Second,
			SessionCleanupInterval: 3 * time.Hour,
			Password: PasswordConfig{
				Argon2MemoryKiB:     19456,
				Argon2Iterations:    2,
				Argon2Parallelism:   1,
				MaxConcurrentHashes: 4,
				MaxWait:             2 * time.Second,
			},
		},
		RateLimit: RateLimitConfig{
			IPv6PrefixLen: 64,
			Anonymous:     BucketConfig{PerMinute: 600, Burst: 100},
			AuthFailure:   BucketConfig{PerMinute: 60, Burst: 60},
			Authenticated: BucketConfig{PerMinute: 1200, Burst: 200},
			LoginIP:       BucketConfig{PerMinute: 30, Burst: 10},
			LoginIPEmail:  BucketConfig{PerMinute: 10, Burst: 5},
			RegisterIP:    BucketConfig{PerMinute: 10, Burst: 5},
			PasswordUser:  BucketConfig{PerMinute: 7, Burst: 3},
		},
		// Unlike server.shutdown_timeout and the default.
		Jobs: JobsConfig{DefaultWorkers: 11, PeriodicWorkers: 3, WebhookWorkers: 7, ShutdownTimeout: 12 * time.Second},
		// Each unlike its default and every other key's value, and delivery off
		// unlike the default, so that a key logged from the wrong field shows.
		Webhook: WebhookConfig{DeliveryEnabled: false, RetryDelays: []time.Duration{2 * time.Second, 13 * time.Minute, 7 * time.Hour}, DisableAfter: 17 * time.Hour, RelinkInterval: 19 * time.Second, LogRetention: 719 * time.Hour, MaxPerWorkspace: 29}, Audit: AuditConfig{Retention: 701 * time.Hour},
		// Unlike the defaults and unlike auth.signup_enabled, so that a key
		// logged from the wrong field shows.
		Workspace: WorkspaceConfig{CreationEnabled: false},
		Instance:  InstanceConfig{SourceURL: "https://github.com/open-nerve/NerveProject/tree/{commit}"},
		// Each unlike its default and every other key's value, and not the
		// start of one, so that a key logged from the wrong field shows.
		Cleanup: CleanupConfig{PurgeAfter: 1440 * time.Hour, PurgeInterval: 24 * time.Hour, PurgeBatch: 1000, ExpireLogsInterval: 47 * time.Minute, ExpireLogsBatch: 971, ExpireLogsBudget: 37 * time.Second},
		Issue: IssueConfig{TrimVersionsInterval: 24 * time.Hour, DeleteBatch: 1000, DeleteBudget: 45 * time.Second, AutoArchiveInterval: 24 * time.Hour, WriteGate: WriteGateConfig{PerProject: 9, MaxWait: 1500 * time.Millisecond, MaxQueue: 32},
			WriteLockTimeout: 3 * time.Second},
		Planning:     PlanningConfig{DeleteBatch: 997, DeleteBudget: 43 * time.Second, FreezeInterval: 53 * time.Minute},
		Notification: NotificationConfig{DeleteBatch: 991, DeleteBudget: 41 * time.Second},
		Navigation:   NavigationConfig{DeleteBatch: 983, DeleteBudget: 39 * time.Second},
		Files: FilesConfig{
			UploadTTL: 15 * time.Minute, OperationTimeout: 10 * time.Second, CleanupInterval: time.Hour, CleanupBatch: 100, CleanupBudget: 10 * time.Second, SizeLimit: 7340032, Driver: "local", Local: LocalFilesConfig{Root: "/private/config-test-files"},
			MinTransferBytesPerSecond: 262144, TransferGrace: 16 * time.Second, TransferIdleTimeout: 21 * time.Second,
			MaxTransferDuration: 10 * time.Minute, MaxConcurrentUploads: 9, UploadRate: BucketConfig{PerMinute: 61, Burst: 21},
			MaxConcurrentReads: 63, ReadRate: BucketConfig{PerMinute: 1201, Burst: 201}},
		Log: LogConfig{Level: "info", Format: "json"},
	}
}

func TestValidateAcceptsValidConfig(t *testing.T) {
	if err := validConfig().validate(); err != nil {
		t.Fatalf("validate() = %v, want nil", err)
	}
}

func TestValidateReportsEveryInvalidKey(t *testing.T) {
	cfg := Config{
		Env:      EnvProd,
		Server:   ServerConfig{Addr: "8080", ReadHeaderTimeout: 0, ReadTimeout: 0, WriteTimeout: -time.Second, ShutdownTimeout: -time.Second},
		Database: DatabaseConfig{URL: "", MaxConns: 0},
		Issue:    IssueConfig{WriteGate: WriteGateConfig{MaxQueue: -1}},
		Log:      LogConfig{Level: "verbose", Format: "xml"},
	}
	err := cfg.validate()
	if err == nil {
		t.Fatal("validate() = nil, want errors")
	}
	want := []string{
		`server.addr: must be host:port, e.g. ":8080", got "8080"`,
		"server.read_header_timeout: must be positive, got 0s",
		"server.read_timeout: must be positive, got 0s",
		"server.write_timeout: must be positive, got -1s",
		"server.shutdown_timeout: must be positive, got -1s",
		"server.request_timeout: must be positive, got 0s",
		"server.max_body_bytes: must be at least 1, got 0",
		"database.url: is required",
		"database.max_conns: must be at least 1, got 0",
		"database.commit_timeout: must be positive, got 0s",
		"webhook.retry_delays: must list from 1 to 10 delays, got 0",
		"webhook.disable_after: must be from 1s to 720h0m0s, got 0s",
		"webhook.relink_interval: must be from 1s to 1h0m0s, got 0s",
		"webhook.log_retention: must be at least 1h, got 0s",
		"webhook.max_per_workspace: must be from 1 to 1000, got 0",
		"audit.retention: must be at least 1h, got 0s",
		"auth.access_token_ttl: must be positive, got 0s",
		"auth.session_ttl: must be positive, got 0s",
		"auth.session_cleanup_interval: must be at least 1s, got 0s",
		"auth.jwt.private_key_file: is required in prod: a PKCS#8 PEM Ed25519 private key, e.g. from openssl genpkey -algorithm ed25519",
		"auth.password.argon2_iterations: must be at least 1, got 0",
		"auth.password.argon2_parallelism: must be at least 1, got 0",
		"auth.password.argon2_memory_kib: must be at least 8 per lane (8), got 0",
		"auth.password.max_concurrent_hashes: must be at least 1, got 0",
		"auth.password.max_wait: must be positive, got 0s",
		"auth.refresh_deadline: must be positive, got 0s",
		"ratelimit.ipv6_prefix_len: must be from 1 to 128, got 0",
		"ratelimit.anonymous.per_minute: must be at least 1, got 0",
		"ratelimit.anonymous.burst: must be at least 1, got 0",
		"ratelimit.auth_failure.per_minute: must be at least 1, got 0",
		"ratelimit.auth_failure.burst: must be at least 1, got 0",
		"ratelimit.authenticated.per_minute: must be at least 1, got 0",
		"ratelimit.authenticated.burst: must be at least 1, got 0",
		"ratelimit.login_ip.per_minute: must be at least 1, got 0",
		"ratelimit.login_ip.burst: must be at least 1, got 0",
		"ratelimit.login_ip_email.per_minute: must be at least 1, got 0",
		"ratelimit.login_ip_email.burst: must be at least 1, got 0",
		"ratelimit.register_ip.per_minute: must be at least 1, got 0",
		"ratelimit.register_ip.burst: must be at least 1, got 0",
		"ratelimit.password_user.per_minute: must be at least 1, got 0",
		"ratelimit.password_user.burst: must be at least 1, got 0",
		"cleanup.purge_after: must be positive, got 0s",
		"cleanup.purge_interval: must be at least 1s, got 0s",
		"cleanup.purge_batch: must be from 1 to 2147483647, got 0",
		"cleanup.expire_logs_interval: must be at least 1s, got 0s",
		"cleanup.expire_logs_batch: must be from 1 to 10000, got 0",
		"cleanup.expire_logs_budget: must be positive and leave 5s before duration overflow, got 0s",
		"issue.trim_versions_interval: must be at least 1s, got 0s",
		"issue.delete_batch: must be from 1 to 2147483647, got 0",
		"issue.delete_budget: must be positive and leave 5s before duration overflow, got 0s",
		"issue.auto_archive_interval: must be at least 1s, got 0s",
		"issue.write_gate.per_project: must be at least 1, got 0",
		"issue.write_gate.max_wait: must be positive, got 0s",
		"issue.write_gate.max_queue: must not be negative, got -1",
		"issue.write_lock_timeout: must be positive, got 0s",
		"planning.delete_batch: must be from 1 to 2147483647, got 0",
		"planning.delete_budget: must be positive and leave 5s before duration overflow, got 0s",
		"planning.freeze_interval: must be at least 1s, got 0s",
		"notification.delete_batch: must be from 1 to 2147483647, got 0",
		"notification.delete_budget: must be positive and leave 5s before duration overflow, got 0s",
		"navigation.delete_batch: must be from 1 to 2147483647, got 0",
		"navigation.delete_budget: must be positive and leave 5s before duration overflow, got 0s",
		"jobs.shutdown_timeout: must be positive, got 0s",
		"jobs.default_workers: must be at least 1, got 0",
		"jobs.periodic_workers: must be at least 1, got 0",
		"jobs.webhook_workers: must be at least 1, got 0",
		"instance.source_url: is required",
		"files.upload_ttl: must be from 10s to 15m0s, got 0s",
		"files.operation_timeout: must be from 1s to 10s, got 0s",
		"files.cleanup_interval: must be from 1m0s to 24h0m0s, got 0s",
		"files.cleanup_budget: must be from 1s to 30s, got 0s",
		"files.cleanup_batch: must be from 1 to 1000, got 0",
		"files.size_limit: must be from 1 to 104857600, got 0",
		"files.driver: must be local or s3",
		"files.min_transfer_bytes_per_second: must be from 1024 to 1073741824, got 0",
		"files.transfer_grace: must be positive and at most 1m, got 0s",
		"files.transfer_idle_timeout: must be positive and at most 1m, got 0s",
		"files.max_transfer_duration: must be positive and at most 1h, got 0s",
		"files.max_concurrent_uploads: must be from 1 to 256, got 0",
		"files.max_concurrent_reads: must be from 1 to 256, got 0",
		"files.upload_rate.per_minute: must be at least 1, got 0",
		"files.upload_rate.burst: must be at least 1, got 0",
		"files.read_rate.per_minute: must be at least 1, got 0",
		"files.read_rate.burst: must be at least 1, got 0",
		`log.level: must be one of debug, info, warn, error, got "verbose"`,
		`log.format: must be text or json, got "xml"`,
	}
	if got := err.Error(); got != strings.Join(want, "\n") {
		t.Errorf("validate() errors:\n%s\nwant:\n%s", got, strings.Join(want, "\n"))
	}
}

func TestValidateCrossKeyRules(t *testing.T) {
	tests := []struct {
		name   string
		change func(*Config)
		want   string
	}{
		{
			name: "outbound allowlist outside test",
			change: func(c *Config) {
				c.Env = EnvDev
				c.Outbound.AllowCIDRs = []string{"127.0.0.1/32"}
			},
			want: "outbound.allow_cidrs: must be empty outside test",
		},
		{
			name:   "malformed outbound prefix",
			change: func(c *Config) { c.Outbound.AllowCIDRs = []string{"127.0.0.1/32", "broken"} },
			want:   "outbound.allow_cidrs: entry 2 must be a CIDR prefix",
		},
		{
			// read_timeout is the budget for the whole request, so the headers
			// alone may not be allowed longer.
			name:   "header timeout above read timeout",
			change: func(c *Config) { c.Server.ReadHeaderTimeout = 40 * time.Second },
			want:   "server.read_header_timeout: must not exceed server.read_timeout (30s), got 40s",
		},
		{
			name:   "request timeout not below write timeout",
			change: func(c *Config) { c.Server.RequestTimeout = 60 * time.Second },
			want:   "server.request_timeout: must be less than server.write_timeout (1m0s), got 1m0s",
		},
		{
			name:   "session not longer than an access token",
			change: func(c *Config) { c.Auth.SessionTTL = 15 * time.Minute },
			want:   "auth.session_ttl: must be longer than auth.access_token_ttl (15m0s), got 15m0s",
		},
		{
			name: "argon2 memory below 8 KiB per lane",
			change: func(c *Config) {
				c.Auth.Password.Argon2Parallelism = 4
				c.Auth.Password.Argon2MemoryKiB = 31
			},
			want: "auth.password.argon2_memory_kib: must be at least 8 per lane (32), got 31",
		},
		{
			name:   "prod without a signing key",
			change: func(c *Config) { c.Env = EnvProd },
			want:   "auth.jwt.private_key_file: is required in prod: a PKCS#8 PEM Ed25519 private key, e.g. from openssl genpkey -algorithm ed25519",
		},
		{
			// The server must be done with a refresh before the web client
			// gives up on it after 8 s (M2 design 3.5, 7.1).
			name:   "refresh deadline and commit timeout reach the web client's timeout",
			change: func(c *Config) { c.Auth.RefreshDeadline = 6 * time.Second },
			want:   "auth.refresh_deadline: plus database.commit_timeout (2s) must be less than 8s, the web client's refresh timeout, got 6s",
		},
		{
			// The client IP is unmapped before it is compared (M2 design 3.10).
			name: "IPv4-mapped trusted proxy",
			change: func(c *Config) {
				c.Server.TrustedProxies = append(c.Server.TrustedProxies, netip.MustParsePrefix("::ffff:10.0.0.0/104"))
			},
			want: "server.trusted_proxies: ::ffff:10.0.0.0/104 is an IPv4-mapped IPv6 prefix, which no address matches: write the IPv4 prefix",
		},
		{
			// Every client could then choose its own IP (M2 design 3.10).
			name: "every IPv4 address trusted",
			change: func(c *Config) {
				c.Server.TrustedProxies = append(c.Server.TrustedProxies, netip.MustParsePrefix("0.0.0.0/0"))
			},
			want: "server.trusted_proxies: 0.0.0.0/0 trusts every address, so any client could choose its own IP; list only your proxies' addresses",
		},
		{
			name: "every IPv6 address trusted",
			change: func(c *Config) {
				c.Server.TrustedProxies = append(c.Server.TrustedProxies, netip.MustParsePrefix("::/0"))
			},
			want: "server.trusted_proxies: ::/0 trusts every address, so any client could choose its own IP; list only your proxies' addresses",
		},
		{
			// River's documentation says a periodic interval should never be
			// less than one second; River does not enforce it, validate does.
			name:   "session cleanup more often than once a second",
			change: func(c *Config) { c.Auth.SessionCleanupInterval = 500 * time.Millisecond },
			want:   "auth.session_cleanup_interval: must be at least 1s, got 500ms",
		},
		{
			name:   "negative jobs shutdown timeout",
			change: func(c *Config) { c.Jobs.ShutdownTimeout = -time.Second },
			want:   "jobs.shutdown_timeout: must be positive, got -1s",
		},
		{
			name:   "negative file size limit",
			change: func(c *Config) { c.Files.SizeLimit = -1 },
			want:   "files.size_limit: must be from 1 to 104857600, got -1",
		},
		{
			name:   "IPv6 prefix longer than an address",
			change: func(c *Config) { c.RateLimit.IPv6PrefixLen = 129 },
			want:   "ratelimit.ipv6_prefix_len: must be from 1 to 128, got 129",
		},
		{
			// A write may wait max_wait at the gate and then its lock
			// timeout for a lock, and must still answer 503 before its
			// request's deadline (M4 design 3.5, 11.11).
			name:   "gate wait and lock timeout reaching the request timeout",
			change: func(c *Config) { c.Issue.WriteLockTimeout = 13500 * time.Millisecond },
			want:   "issue.write_lock_timeout: plus issue.write_gate.max_wait (1.5s) must be less than server.request_timeout (15s), got 13.5s",
		},
		{
			// Each wait alone is well under the request timeout.
			name: "gate wait and lock timeout past the request timeout",
			change: func(c *Config) {
				c.Issue.WriteGate.MaxWait = 11 * time.Second
				c.Issue.WriteLockTimeout = 5 * time.Second
			},
			want: "issue.write_lock_timeout: plus issue.write_gate.max_wait (11s) must be less than server.request_timeout (15s), got 5s",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			cfg := validConfig()
			tt.change(&cfg)
			if err := cfg.validate(); err == nil || err.Error() != tt.want {
				t.Errorf("validate() = %v, want %q", err, tt.want)
			}
		})
	}
}

// Every bucket in RateLimitConfig is validated from its own settings, under
// its own key: with only one setting of one bucket invalid, validate reports
// that key and nothing else. The buckets are found by reflection, so a bucket
// added to the struct but not to validate fails here too.
func TestValidateChecksEachBucketUnderItsOwnKey(t *testing.T) {
	limits := reflect.TypeFor[RateLimitConfig]()
	buckets := 0
	for i := range limits.NumField() {
		field := limits.Field(i)
		if field.Type != reflect.TypeFor[BucketConfig]() {
			continue
		}
		buckets++
		for _, setting := range []struct {
			key  string
			zero func(*BucketConfig)
		}{
			{"per_minute", func(b *BucketConfig) { b.PerMinute = 0 }},
			{"burst", func(b *BucketConfig) { b.Burst = 0 }},
		} {
			key := "ratelimit." + field.Tag.Get("koanf") + "." + setting.key
			t.Run(key, func(t *testing.T) {
				cfg := validConfig()
				setting.zero(reflect.ValueOf(&cfg.RateLimit).Elem().Field(i).Addr().Interface().(*BucketConfig))
				want := key + ": must be at least 1, got 0"
				if err := cfg.validate(); err == nil || err.Error() != want {
					t.Errorf("validate() = %v, want only %q", err, want)
				}
			})
		}
	}
	if buckets == 0 {
		t.Fatal("RateLimitConfig has no BucketConfig field; want the buckets to be found")
	}
}

// The minimum is inclusive: an interval of exactly one second is allowed.
func TestValidateAcceptsACleanupIntervalOfOneSecond(t *testing.T) {
	cfg := validConfig()
	cfg.Auth.SessionCleanupInterval = time.Second
	if err := cfg.validate(); err != nil {
		t.Errorf("validate() = %v, want nil", err)
	}
}

// The write gate's minimums are inclusive: per_project 1 and max_queue 0
// (no queue) are allowed.
func TestValidateAcceptsTheWriteGatesMinimums(t *testing.T) {
	cfg := validConfig()
	cfg.Issue.WriteGate.PerProject = 1
	cfg.Issue.WriteGate.MaxQueue = 0
	if err := cfg.validate(); err != nil {
		t.Errorf("validate() = %v, want nil", err)
	}
}

// A write's gate wait and lock timeout may together come up to just under
// the request timeout.
func TestValidateAcceptsWriteWaitsJustUnderTheRequestTimeout(t *testing.T) {
	cfg := validConfig()
	cfg.Issue.WriteLockTimeout = cfg.Server.RequestTimeout - cfg.Issue.WriteGate.MaxWait - time.Millisecond
	if err := cfg.validate(); err != nil {
		t.Errorf("validate() = %v, want nil", err)
	}
}

// Only prod requires the signing key file; dev and test generate a key.
func TestValidateAcceptsProdWithASigningKeyFile(t *testing.T) {
	cfg := validConfig()
	cfg.Env = EnvProd
	cfg.Auth.JWT.PrivateKeyFile = "/etc/nerve/jwt.pem"

	if err := cfg.validate(); err != nil {
		t.Errorf("validate() = %v, want nil", err)
	}
}
