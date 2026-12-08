package config

import (
	"net/netip"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"testing/fstest"
	"time"
)

const testBase = `
server:
  addr: ":8080"
  read_header_timeout: 5s
  read_timeout: 30s
  write_timeout: 60s
  shutdown_timeout: 20s
  request_timeout: 15s
  max_body_bytes: 1048576
  addr_file: ""
  trusted_proxies: []
database:
  url: ""
  max_conns: 10
  auto_migrate: true
  commit_timeout: 2s
auth:
  signup_enabled: false
  access_token_ttl: 15m
  session_ttl: 720h
  refresh_deadline: 4s
  session_cleanup_interval: 1h
  jwt:
    private_key_file: ""
  password:
    argon2_memory_kib: 19456
    argon2_iterations: 2
    argon2_parallelism: 1
    max_concurrent_hashes: 4
    max_wait: 2s
ratelimit:
  ipv6_prefix_len: 64
  anonymous: {per_minute: 600, burst: 100}
  auth_failure: {per_minute: 60, burst: 60}
  authenticated: {per_minute: 1200, burst: 200}
  login_ip: {per_minute: 30, burst: 10}
  login_ip_email: {per_minute: 10, burst: 5}
  register_ip: {per_minute: 10, burst: 5}
  password_user: {per_minute: 5, burst: 5}
outbound:
  allow_cidrs: []
jobs: {default_workers: 10, periodic_workers: 2, webhook_workers: 5, shutdown_timeout: 10s}
workspace: {creation_enabled: true}
cleanup:
  purge_after: 1440h
  purge_interval: 24h
  purge_batch: 1000
  expire_logs_interval: 1h
  expire_logs_batch: 1000
  expire_logs_budget: 30s
webhook: {delivery_enabled: true, retry_delays: [1m, 5m, 30m, 2h, 6h], disable_after: 24h, relink_interval: 10s, log_retention: 720h, max_per_workspace: 20}
audit: {retention: 720h}
issue:
  trim_versions_interval: 24h
  delete_batch: 1000
  delete_budget: 45s
  auto_archive_interval: 24h
  write_gate:
    per_project: 2
    max_wait: 2s
    max_queue: 64
  write_lock_timeout: 5s
planning:
  delete_batch: 1000
  delete_budget: 45s
  freeze_interval: 1h
notification:
  delete_batch: 1000
  delete_budget: 45s
navigation:
  delete_batch: 1000
  delete_budget: 45s
files:
  upload_ttl: 15m
  operation_timeout: 10s
  cleanup_interval: 1h
  cleanup_batch: 100
  cleanup_budget: 10s
  size_limit: 5242880
  driver: local
  local:
    root: ./data/files
  min_transfer_bytes_per_second: 131072
  transfer_grace: 15s
  transfer_idle_timeout: 30s
  max_transfer_duration: 15m
  max_concurrent_transfers: 16
  transfer_rate: {per_minute: 60, burst: 20}
log:
  level: info
  format: json
`

func embedded(profiles map[string]string) fstest.MapFS {
	fsys := fstest.MapFS{"config.yaml": {Data: []byte(testBase)}}
	for name, content := range profiles {
		fsys["config."+name+".yaml"] = &fstest.MapFile{Data: []byte(content)}
	}
	return fsys
}

func writeFile(t *testing.T, dir, name, content string) string {
	t.Helper()
	path := filepath.Join(dir, name)
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestLoadAppliesLayersInOrder(t *testing.T) {
	dir := t.TempDir()
	writeFile(t, dir, "config.yaml", "log:\n  format: text\ndatabase:\n  max_conns: 20\n")
	writeFile(t, dir, "config.dev.yaml", "database:\n  max_conns: 30\nserver:\n  shutdown_timeout: 30s\n")
	local := writeFile(t, t.TempDir(), "config.local.yaml", "server:\n  shutdown_timeout: 40s\n  read_header_timeout: 7s\n")

	cfg, err := Load(Sources{
		Embedded: embedded(map[string]string{"dev": "database:\n  url: postgres://embedded-dev\nlog:\n  level: debug\n"}),
		Environ: []string{
			"NERVE_CONFIG_DIR=" + dir,
			"NERVE_SERVER__READ_HEADER_TIMEOUT=9s",
			"NERVE_DATABASE__AUTO_MIGRATE=false",
			"NERVE_AUTH__SIGNUP_ENABLED=true",
			"NERVE_AUTH__PASSWORD__ARGON2_MEMORY_KIB=64",
			"NERVE_SERVER__TRUSTED_PROXIES=10.0.0.0/8,fd00::/8",
			"NERVE_RATELIMIT__LOGIN_IP__BURST=3",
			"NERVE_RATELIMIT__PASSWORD_USER__PER_MINUTE=7",
			"NERVE_AUTH__SESSION_CLEANUP_INTERVAL=90s",
			"NERVE_JOBS__SHUTDOWN_TIMEOUT=7s",
			"NERVE_WORKSPACE__CREATION_ENABLED=false",
			"NERVE_ISSUE__WRITE_GATE__MAX_QUEUE=8",
			"NERVE_FILES__SIZE_LIMIT=1024",
		},
		LocalFile: local,
	})
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}

	want := Config{
		Env: EnvDev, // NERVE_ENV defaults to dev
		Server: ServerConfig{
			Addr:              ":8080",         // built-in config.yaml
			ReadHeaderTimeout: 9 * time.Second, // environment beats config.local.yaml
			ReadTimeout:       30 * time.Second,
			WriteTimeout:      60 * time.Second,
			ShutdownTimeout:   40 * time.Second,
			RequestTimeout:    15 * time.Second,
			MaxBodyBytes:      1048576,
			TrustedProxies:    []netip.Prefix{netip.MustParsePrefix("10.0.0.0/8"), netip.MustParsePrefix("fd00::/8")}, // environment
		},
		Database: DatabaseConfig{
			URL:           "postgres://embedded-dev", // built-in config.dev.yaml
			MaxConns:      30,                        // config dir: config.dev.yaml beats config.yaml
			AutoMigrate:   false,                     // environment
			CommitTimeout: 2 * time.Second,
		},
		Auth: AuthConfig{
			SignupEnabled:          true, // environment
			AccessTokenTTL:         15 * time.Minute,
			SessionTTL:             720 * time.Hour,
			RefreshDeadline:        4 * time.Second,
			SessionCleanupInterval: 90 * time.Second, // environment
			Password: PasswordConfig{
				Argon2MemoryKiB:     64, // environment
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
			LoginIP:       BucketConfig{PerMinute: 30, Burst: 3}, // environment
			LoginIPEmail:  BucketConfig{PerMinute: 10, Burst: 5},
			RegisterIP:    BucketConfig{PerMinute: 10, Burst: 5},
			PasswordUser:  BucketConfig{PerMinute: 7, Burst: 5}, // environment
		},
		Outbound: OutboundConfig{AllowCIDRs: []string{}}, Webhook: WebhookConfig{DeliveryEnabled: true, RetryDelays: []time.Duration{time.Minute, 5 * time.Minute, 30 * time.Minute, 2 * time.Hour, 6 * time.Hour}, DisableAfter: 24 * time.Hour, RelinkInterval: 10 * time.Second, LogRetention: 720 * time.Hour, MaxPerWorkspace: 20}, Audit: AuditConfig{Retention: 720 * time.Hour},
		Jobs:      JobsConfig{DefaultWorkers: 10, PeriodicWorkers: 2, WebhookWorkers: 5, ShutdownTimeout: 7 * time.Second}, // environment
		Workspace: WorkspaceConfig{CreationEnabled: false},                                                                 // environment
		Cleanup:   CleanupConfig{PurgeAfter: 1440 * time.Hour, PurgeInterval: 24 * time.Hour, PurgeBatch: 1000, ExpireLogsInterval: time.Hour, ExpireLogsBatch: 1000, ExpireLogsBudget: 30 * time.Second},
		Issue: IssueConfig{
			TrimVersionsInterval: 24 * time.Hour, DeleteBatch: 1000, DeleteBudget: 45 * time.Second,
			WriteGate:           WriteGateConfig{PerProject: 2, MaxWait: 2 * time.Second, MaxQueue: 8}, // max_queue: environment
			WriteLockTimeout:    5 * time.Second,
			AutoArchiveInterval: 24 * time.Hour,
		},
		Planning:     PlanningConfig{DeleteBatch: 1000, DeleteBudget: 45 * time.Second, FreezeInterval: time.Hour},
		Notification: NotificationConfig{DeleteBatch: 1000, DeleteBudget: 45 * time.Second},
		Navigation:   NavigationConfig{DeleteBatch: 1000, DeleteBudget: 45 * time.Second},
		Files: FilesConfig{
			UploadTTL: 15 * time.Minute, OperationTimeout: 10 * time.Second, CleanupInterval: time.Hour, CleanupBatch: 100, CleanupBudget: 10 * time.Second, SizeLimit: 1024, Driver: "local", Local: LocalFilesConfig{Root: "./data/files"}, // size: environment
			MinTransferBytesPerSecond: 131072, TransferGrace: 15 * time.Second, TransferIdleTimeout: 30 * time.Second,
			MaxTransferDuration: 15 * time.Minute, MaxConcurrentTransfers: 16, TransferRate: BucketConfig{PerMinute: 60, Burst: 20}},
		Log: LogConfig{Level: "debug", Format: "text"},
	}
	if !reflect.DeepEqual(cfg, want) {
		t.Errorf("Load() =\n%+v\nwant\n%+v", cfg, want)
	}
}

// A list key comes from YAML as a list and from the environment as one
// comma-separated value; the empty value is the empty list.
func TestLoadReadsTrustedProxies(t *testing.T) {
	yaml := "server:\n  trusted_proxies: [192.0.2.0/24, \"2001:db8::/32\"]\n"
	tests := []struct {
		name    string
		profile string
		environ []string
		want    []netip.Prefix
	}{
		{"from YAML", yaml, nil, []netip.Prefix{netip.MustParsePrefix("192.0.2.0/24"), netip.MustParsePrefix("2001:db8::/32")}},
		{"from the environment", "", []string{"NERVE_SERVER__TRUSTED_PROXIES= 192.0.2.0/24 ,2001:db8::/32"},
			[]netip.Prefix{netip.MustParsePrefix("192.0.2.0/24"), netip.MustParsePrefix("2001:db8::/32")}},
		{"emptied by the environment", yaml, []string{"NERVE_SERVER__TRUSTED_PROXIES="}, []netip.Prefix{}},
		{"none", "", nil, []netip.Prefix{}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			cfg, err := Load(Sources{
				Embedded: embedded(map[string]string{"test": tt.profile}),
				Environ:  append([]string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x"}, tt.environ...),
			})
			if err != nil || !reflect.DeepEqual(cfg.Server.TrustedProxies, tt.want) {
				t.Errorf("Load() = %#v, %v; want %v", cfg.Server.TrustedProxies, err, tt.want)
			}
		})
	}
}

func TestLoadSelectsProfile(t *testing.T) {
	local := writeFile(t, t.TempDir(), "config.local.yaml", "log:\n  level: error\n")
	cfg, err := Load(Sources{
		Embedded: embedded(map[string]string{"test": "log:\n  level: warn\n"}),
		Environ:  []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://from-env"},
		// Only the dev profile reads the local file.
		LocalFile: local,
	})
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if cfg.Env != EnvTest || cfg.Log.Level != "warn" || cfg.Database.URL != "postgres://from-env" {
		t.Errorf("Load() = %+v, want test profile, level warn and the URL from the environment", cfg)
	}
}

func TestLoadIgnoresMissingOptionalFiles(t *testing.T) {
	_, err := Load(Sources{
		Embedded:  embedded(map[string]string{"dev": "database:\n  url: postgres://embedded-dev\n"}),
		Environ:   []string{"NERVE_CONFIG_DIR=" + t.TempDir()},
		LocalFile: filepath.Join(t.TempDir(), "config.local.yaml"),
	})
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
}

func TestLoadSkipsVariablesThatAreNotKeys(t *testing.T) {
	cfg, err := Load(Sources{
		Embedded: embedded(map[string]string{"prod": ""}),
		Environ: []string{
			"NERVE_ENV=prod",
			"NERVE_CONFIG_DIR=" + t.TempDir(),
			"NERVE_DEV_DB_PORT=55433",
			"NERVE_DATABASE__URL=postgres://from-env",
			"NERVE_AUTH__JWT__PRIVATE_KEY_FILE=/etc/nerve/jwt.pem",
			"OTHER__VAR=ignored",
		},
	})
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if cfg.Database.URL != "postgres://from-env" {
		t.Errorf("database.url = %q, want the value of NERVE_DATABASE__URL", cfg.Database.URL)
	}
}

func TestLoadErrors(t *testing.T) {
	tests := []struct {
		name    string
		environ []string
		dirFile string // content of config.yaml in NERVE_CONFIG_DIR, if any
		want    string
	}{
		{
			name:    "unknown profile",
			environ: []string{"NERVE_ENV=staging"},
			want:    `NERVE_ENV must be one of dev, test, prod, got "staging"`,
		},
		{
			name:    "config dir does not exist",
			environ: []string{"NERVE_ENV=test", "NERVE_CONFIG_DIR=/does/not/exist"},
			want:    "NERVE_CONFIG_DIR=/does/not/exist is not a directory",
		},
		{
			name:    "required key missing",
			environ: []string{"NERVE_ENV=test"},
			want:    "invalid configuration:\ndatabase.url: is required",
		},
		{
			name:    "unknown key in the environment",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x", "NERVE_DATABSE__URL=postgres://x"},
			want:    "has invalid keys: databse",
		},
		{
			name:    "unknown key in a file",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x"},
			dirFile: "database:\n  max_con: 5\n",
			want:    "'database' has invalid keys: max_con",
		},
		{
			name:    "malformed duration",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x", "NERVE_SERVER__SHUTDOWN_TIMEOUT=soon"},
			want:    `'server.shutdown_timeout' time: invalid duration "soon"`,
		},
		{
			name:    "number where a duration is expected",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x"},
			dirFile: "server:\n  shutdown_timeout: 20\n",
			want:    `'server.shutdown_timeout' must be a duration such as "5s", got 20`,
		},
		{
			name:    "malformed number",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x", "NERVE_DATABASE__MAX_CONNS=many"},
			want:    "'database.max_conns'",
		},
		{
			name:    "malformed YAML",
			environ: []string{"NERVE_ENV=test"},
			dirFile: "server: [",
			want:    "config.yaml: yaml:",
		},
		// Weakly typed decoding would read an empty value as false or 0 (M0-P2 handoff 8).
		{
			name:    "empty boolean in the environment",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x", "NERVE_AUTH__SIGNUP_ENABLED="},
			want:    "'auth.signup_enabled' must not be empty",
		},
		{
			name:    "empty number in the environment",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x", "NERVE_DATABASE__MAX_CONNS="},
			want:    "'database.max_conns' must not be empty",
		},
		{
			name:    "empty duration in the environment",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x", "NERVE_AUTH__SESSION_TTL="},
			want:    "'auth.session_ttl' must not be empty",
		},
		// A YAML key without a value would leave its key at the zero value,
		// whatever the layers below it say (M2/P1 review M2).
		{
			name:    "boolean without a value in YAML",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x"},
			dirFile: "auth:\n  signup_enabled:\n",
			want:    "invalid configuration:\nauth.signup_enabled: must not be null (a key without a value in YAML)",
		},
		{
			name:    "section without a value in YAML",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x"},
			dirFile: "ratelimit:\n",
			want:    "invalid configuration:\nratelimit: must not be null (a key without a value in YAML)",
		},
		// A list is one value to koanf: the decoder would turn a null in it
		// into a zero element.
		{
			name:    "null in a list in YAML",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x"},
			dirFile: "server:\n  trusted_proxies: [10.0.0.0/8, ~]\n",
			want:    "invalid configuration:\nserver.trusted_proxies[1]: must not be null (a key without a value in YAML)",
		},
		{
			name:    "nulls nested in a list in YAML",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x"},
			dirFile: "server:\n  trusted_proxies: [[10.0.0.0/8, ~], {via: ~}]\n",
			want: "invalid configuration:\n" +
				"server.trusted_proxies[0][1]: must not be null (a key without a value in YAML)\n" +
				"server.trusted_proxies[1].via: must not be null (a key without a value in YAML)",
		},
		// Weakly typed decoding would wrap or cut a number its type cannot
		// hold (M2/P1 review M2).
		{
			name:    "negative number for an unsigned key",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x"},
			dirFile: "auth:\n  password:\n    argon2_memory_kib: -1\n",
			want:    "'auth.password.argon2_memory_kib' must be a whole number from 0 to 4294967295, got -1",
		},
		{
			name:    "number too large for its key",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x"},
			dirFile: "database:\n  max_conns: 5000000000\n",
			want:    "'database.max_conns' must be a whole number from -2147483648 to 2147483647, got 5000000000",
		},
		{
			name:    "fraction for a whole number",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x"},
			dirFile: "ratelimit:\n  login_ip:\n    burst: 1.5\n",
			want:    "'ratelimit.login_ip.burst' must be a whole number from -9223372036854775808 to 9223372036854775807, got 1.5",
		},
		// 2^63 is the first float past a 64-bit signed key, and float64 rounds
		// that key's maximum, 2^63-1, up to it.
		{
			name:    "float past an int64 key",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x"},
			dirFile: "server:\n  max_body_bytes: 9223372036854775808.0\n",
			want:    "'server.max_body_bytes' must be a whole number from -9223372036854775808 to 9223372036854775807, got 9.223372036854776e+18",
		},
		{
			name:    "float past an int key",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x"},
			dirFile: "ratelimit:\n  anonymous:\n    per_minute: 9223372036854775808.0\n",
			want:    "'ratelimit.anonymous.per_minute' must be a whole number from -9223372036854775808 to 9223372036854775807, got 9.223372036854776e+18",
		},
		{
			name:    "float past an unsigned key",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x"},
			dirFile: "auth:\n  password:\n    argon2_parallelism: 256.0\n",
			want:    "'auth.password.argon2_parallelism' must be a whole number from 0 to 255, got 256",
		},
		{
			name:    "negative number for an unsigned key in the environment",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x", "NERVE_AUTH__PASSWORD__ARGON2_ITERATIONS=-1"},
			want:    "'auth.password.argon2_iterations' cannot parse value as 'uint32'",
		},
		{
			name:    "malformed CIDR",
			environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://x", "NERVE_SERVER__TRUSTED_PROXIES=10.0.0.1"},
			want:    "'server.trusted_proxies[0]' netip.ParsePrefix: no '/'",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			environ := tt.environ
			if tt.dirFile != "" {
				dir := t.TempDir()
				writeFile(t, dir, "config.yaml", tt.dirFile)
				environ = append(environ, "NERVE_CONFIG_DIR="+dir)
			}
			_, err := Load(Sources{Embedded: embedded(map[string]string{"test": ""}), Environ: environ})
			if err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Errorf("Load() error = %v, want it to contain %q", err, tt.want)
			}
		})
	}
}
