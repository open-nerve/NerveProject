package configs_test

import (
	"net/netip"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/configs"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
)

// The default buckets (M2 design 3.10), and the test profile's, raised so
// that one IP can sign many accounts up and in.
var (
	defaultLimits = config.RateLimitConfig{
		IPv6PrefixLen: 64,
		Anonymous:     config.BucketConfig{PerMinute: 600, Burst: 100},
		AuthFailure:   config.BucketConfig{PerMinute: 60, Burst: 60},
		Authenticated: config.BucketConfig{PerMinute: 1200, Burst: 200},
		LoginIP:       config.BucketConfig{PerMinute: 30, Burst: 10},
		LoginIPEmail:  config.BucketConfig{PerMinute: 10, Burst: 5},
		RegisterIP:    config.BucketConfig{PerMinute: 10, Burst: 5},
		PasswordUser:  config.BucketConfig{PerMinute: 5, Burst: 5},
	}
	high       = config.BucketConfig{PerMinute: 600000, Burst: 100000}
	testLimits = config.RateLimitConfig{
		IPv6PrefixLen: 64, Anonymous: high, AuthFailure: high, Authenticated: high, LoginIP: high, LoginIPEmail: high, RegisterIP: high,
		PasswordUser: high,
	}
	// webhook.retry_delays: config.yaml's, and a second each in test (M8 P2c
	// spec §2.3).
	defaultDelays = []time.Duration{time.Minute, 5 * time.Minute, 30 * time.Minute, 2 * time.Hour, 6 * time.Hour}
	testDelays    = []time.Duration{time.Second, time.Second, time.Second, time.Second, time.Second}
)

func TestBuiltInProfiles(t *testing.T) {
	const devURL = "postgres://nerve:nerve@localhost:55432/nerve?sslmode=disable"
	tests := []struct {
		env         string
		addr        string // expected server.addr
		url         string // expected database.url
		autoMigrate bool
		signup      bool          // auth.signup_enabled: closed in prod unless overridden (M2 design decision 2)
		argon2      uint32        // auth.password.argon2_memory_kib
		iterations  uint32        // auth.password.argon2_iterations
		keyFile     string        // auth.jwt.private_key_file
		cleanup     time.Duration // auth.session_cleanup_interval
		limits      config.RateLimitConfig
		allowCIDRs  []string
		webhook     []string        // webhook.allow_cidrs: off (empty) by default, settable in every profile (M8 P2b spec §2.4)
		delays      []time.Duration // webhook.retry_delays (M8 P2c spec §2.3)
		disable     time.Duration   // webhook.disable_after (M8 P2d spec §2.3)
		relink      time.Duration   // webhook.relink_interval (M8 P2d spec §2.3)
		hooks       int             // webhook.max_per_workspace (M8 P2c spec R23)
		expireLogs  time.Duration   // cleanup.expire_logs_interval
		level       string
		format      string
	}{
		{env: "dev", addr: "127.0.0.1:8080", url: devURL, autoMigrate: true, signup: true, argon2: 19456, iterations: 2, cleanup: time.Hour, limits: defaultLimits, allowCIDRs: []string{}, webhook: []string{}, delays: defaultDelays, disable: 24 * time.Hour, relink: 10 * time.Second, hooks: 20, expireLogs: time.Hour, level: "debug", format: "text"},
		{env: "test", addr: ":8080", url: "postgres://from-env", autoMigrate: true, signup: true, argon2: 64, iterations: 1, cleanup: 2 * time.Second, limits: testLimits, allowCIDRs: []string{"127.0.0.1/32"}, webhook: []string{"127.0.0.1/32"}, delays: testDelays, disable: time.Minute, relink: time.Second, hooks: 5, expireLogs: 2 * time.Second, level: "warn", format: "text"},
		{env: "prod", addr: ":8080", url: "postgres://from-env", autoMigrate: false, signup: false, argon2: 19456, iterations: 2, keyFile: "/etc/nerve/jwt.pem", cleanup: time.Hour, limits: defaultLimits, allowCIDRs: []string{}, webhook: []string{}, delays: defaultDelays, disable: 24 * time.Hour, relink: 10 * time.Second, hooks: 20, expireLogs: time.Hour, level: "info", format: "json"},
	}
	for _, tt := range tests {
		t.Run(tt.env, func(t *testing.T) {
			environ := []string{"NERVE_ENV=" + tt.env}
			if tt.env != "dev" {
				environ = append(environ, "NERVE_DATABASE__URL=postgres://from-env")
			}
			if tt.keyFile != "" {
				environ = append(environ, "NERVE_AUTH__JWT__PRIVATE_KEY_FILE="+tt.keyFile)
			}
			cfg, err := config.Load(config.Sources{Embedded: configs.FS(), Environ: environ})
			if err != nil {
				t.Fatalf("Load() error = %v", err)
			}
			want := config.Config{
				Env: tt.env,
				Server: config.ServerConfig{
					Addr:              tt.addr,
					ReadHeaderTimeout: 5 * time.Second,
					ReadTimeout:       30 * time.Second,
					WriteTimeout:      60 * time.Second,
					ShutdownTimeout:   20 * time.Second,
					RequestTimeout:    15 * time.Second,
					MaxBodyBytes:      1 << 20,
					TrustedProxies:    []netip.Prefix{}, // none: the client is the connection's peer
				},
				Database: config.DatabaseConfig{URL: tt.url, MaxConns: 24, AutoMigrate: tt.autoMigrate, CommitTimeout: 2 * time.Second, LockTimeout: 5 * time.Second},
				Auth: config.AuthConfig{
					SignupEnabled:          tt.signup,
					AccessTokenTTL:         15 * time.Minute,
					SessionTTL:             30 * 24 * time.Hour,
					RefreshDeadline:        4 * time.Second,
					SessionCleanupInterval: tt.cleanup,
					JWT:                    config.JWTConfig{PrivateKeyFile: tt.keyFile},
					Password: config.PasswordConfig{
						Argon2MemoryKiB:     tt.argon2,
						Argon2Iterations:    tt.iterations,
						Argon2Parallelism:   1,
						MaxConcurrentHashes: 4,
						MaxWait:             2 * time.Second,
					},
				},
				RateLimit: tt.limits,
				Outbound:  config.OutboundConfig{AllowCIDRs: tt.allowCIDRs},
				Webhook:   config.WebhookConfig{AllowCIDRs: tt.webhook, DeliveryEnabled: true, RetryDelays: tt.delays, DisableAfter: tt.disable, RelinkInterval: tt.relink, LogRetention: 720 * time.Hour, MaxPerWorkspace: tt.hooks},
				Audit:     config.AuditConfig{Retention: 720 * time.Hour},
				Jobs:      config.JobsConfig{DefaultWorkers: 10, PeriodicWorkers: 4, WebhookWorkers: 5, ShutdownTimeout: 10 * time.Second},
				Workspace: config.WorkspaceConfig{CreationEnabled: true},
				Instance:  config.InstanceConfig{SourceURL: "https://github.com/open-nerve/NerveProject/tree/{commit}"},
				Cleanup: config.CleanupConfig{
					PurgeAfter:         1440 * time.Hour,
					PurgeInterval:      map[string]time.Duration{"test": 2 * time.Second, "dev": 24 * time.Hour, "prod": 24 * time.Hour}[tt.env],
					PurgeBatch:         1000,
					ExpireLogsInterval: tt.expireLogs,
					ExpireLogsBatch:    1000,
					ExpireLogsBudget:   30 * time.Second,
				},
				Issue: config.IssueConfig{
					TrimVersionsInterval: map[string]time.Duration{"test": 2 * time.Second, "dev": 24 * time.Hour, "prod": 24 * time.Hour}[tt.env],
					DeleteBatch:          1000,
					DeleteBudget:         45 * time.Second,
					WriteGate:            config.WriteGateConfig{PerProject: 2, MaxWait: 2 * time.Second, MaxQueue: 64},
					AutoArchiveInterval:  map[string]time.Duration{"test": 2 * time.Second, "dev": 24 * time.Hour, "prod": 24 * time.Hour}[tt.env],
				},
				Planning: config.PlanningConfig{DeleteBatch: 1000, DeleteBudget: 45 * time.Second,
					FreezeInterval: map[string]time.Duration{"test": 2 * time.Second, "dev": time.Hour, "prod": time.Hour}[tt.env]},
				Notification: config.NotificationConfig{DeleteBatch: 1000, DeleteBudget: 45 * time.Second},
				Navigation:   config.NavigationConfig{DeleteBatch: 1000, DeleteBudget: 45 * time.Second},
				Files: config.FilesConfig{
					TransferConfig: config.TransferConfig{SizeLimit: 5 << 20, MinTransferBytesPerSecond: 128 << 10, TransferGrace: 15 * time.Second,
						TransferIdleTimeout: 30 * time.Second, MaxTransferDuration: 15 * time.Minute, MaxConcurrentUploads: 16, MaxConcurrentReads: 64},
					UploadTTL: 15 * time.Minute, OperationTimeout: 10 * time.Second, CleanupInterval: time.Hour, CleanupBatch: 100, CleanupBudget: 10 * time.Second,
					Driver: "local", Local: config.LocalFilesConfig{Root: "./data/files"}, S3: config.S3FilesConfig{PathStyle: true},
					UploadRate: config.BucketConfig{PerMinute: 60, Burst: 20},
					ReadRate:   config.BucketConfig{PerMinute: 1200, Burst: 200},
				},
				Log: config.LogConfig{Level: tt.level, Format: tt.format},
			}
			if !reflect.DeepEqual(cfg, want) {
				t.Errorf("Load() =\n%+v\nwant\n%+v", cfg, want)
			}
		})
	}
}

func TestProdRequiresDatabaseURLAndSigningKey(t *testing.T) {
	_, err := config.Load(config.Sources{Embedded: configs.FS(), Environ: []string{"NERVE_ENV=prod"}})
	if err == nil {
		t.Fatal("Load() error = nil, want database.url and auth.jwt.private_key_file to be required")
	}
	for _, key := range []string{"database.url: is required", "auth.jwt.private_key_file: is required in prod"} {
		if !strings.Contains(err.Error(), key) {
			t.Errorf("Load() error = %v, want it to report %q", err, key)
		}
	}
}
