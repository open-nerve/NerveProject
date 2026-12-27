package bootstrap

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"testing/fstest"
	"time"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// sampleMigrations are two probe tables, for the tests of how the app applies
// and reports migrations, whatever the production set holds.
var sampleMigrations = fstest.MapFS{
	"00001_probe_create_widgets.sql": {Data: []byte("-- +goose Up\nCREATE TABLE widgets (id bigint);\n-- +goose Down\nDROP TABLE widgets;\n")},
	"00002_probe_create_gadgets.sql": {Data: []byte("-- +goose Up\nCREATE TABLE gadgets (id bigint);\n-- +goose Down\nDROP TABLE gadgets;\n")},
}

// testWebUI stands in for the built frontend, so tests do not depend on make
// build: index.html and one of Vite's content-hashed assets.
const testIndexHTML = "<!doctype html><title>Nerve test</title>"

const testAsset = "assets/index-1a2b3c4d.js"

var testWebUI = fstest.MapFS{
	"index.html": {Data: []byte(testIndexHTML)},
	testAsset:    {Data: []byte("export {};\n")},
}

const unreachableDB = "postgres://nobody@127.0.0.1:1/nowhere"

// client is more patient than any world's server: a request that takes too
// long is ended by the limits of the world it is sent to.
var client = &http.Client{Timeout: time.Minute}

// roomy is a rate no test here reaches; the tests of a limit set their own.
var roomy = config.BucketConfig{PerMinute: 600000, Burst: 100000}

// testDatabaseConfig are the timeouts of the tests' transactions, the apps'
// (testConfig) and those a test begins itself: the lock timeout is under
// testConfig's request timeout. It is a test-only value, which configuration
// loading would refuse, the write gate's max_wait (testIssueConfig) and it
// together not being under the request timeout; the test worlds'
// configurations are never validated.
var testDatabaseConfig = config.DatabaseConfig{CommitTimeout: 2 * time.Second, LockTimeout: 4 * time.Second}

// testConfig listens on a port the system picks and reports it through
// server.addr_file. Password hashing is cheap: the tests hash many times.
// The session cleanup runs when the app starts and then hourly: only the
// test of the cleanup waits for a second run. cleanup.expire_logs_interval
// is an hour too, as every periodic interval here; the webhook keys take the
// test profile's values (M8 P2c spec §2.3, re-106 I4).
func testConfig(t *testing.T, dbURL string, autoMigrate bool) config.Config {
	t.Helper()
	return config.Config{
		Env: config.EnvTest,
		Server: config.ServerConfig{
			Addr:              "127.0.0.1:0",
			AddrFile:          filepath.Join(t.TempDir(), "addr"),
			ReadHeaderTimeout: time.Second,
			ReadTimeout:       5 * time.Second,
			WriteTimeout:      5 * time.Second,
			ShutdownTimeout:   5 * time.Second,
			RequestTimeout:    5 * time.Second,
			MaxBodyBytes:      1 << 20,
		},
		Database: config.DatabaseConfig{URL: dbURL, MaxConns: 4, AutoMigrate: autoMigrate,
			CommitTimeout: testDatabaseConfig.CommitTimeout, LockTimeout: testDatabaseConfig.LockTimeout},
		Auth: config.AuthConfig{
			SignupEnabled:          true,
			AccessTokenTTL:         15 * time.Minute,
			SessionTTL:             720 * time.Hour,
			RefreshDeadline:        4 * time.Second,
			SessionCleanupInterval: time.Hour,
			Password: config.PasswordConfig{
				Argon2MemoryKiB:     64,
				Argon2Iterations:    1,
				Argon2Parallelism:   1,
				MaxConcurrentHashes: 4,
				MaxWait:             2 * time.Second,
			},
		},
		RateLimit: config.RateLimitConfig{
			IPv6PrefixLen: 64,
			Anonymous:     roomy, AuthFailure: roomy, Authenticated: roomy,
			LoginIP: roomy, LoginIPEmail: roomy, RegisterIP: roomy, PasswordUser: roomy,
		},
		Cleanup:      config.CleanupConfig{PurgeAfter: 60 * 24 * time.Hour, PurgeInterval: time.Hour, PurgeBatch: 1000, ExpireLogsInterval: time.Hour, ExpireLogsBatch: 1000, ExpireLogsBudget: 30 * time.Second},
		Jobs:         config.JobsConfig{DefaultWorkers: 10, PeriodicWorkers: 4, WebhookWorkers: 5, ShutdownTimeout: 5 * time.Second},
		Workspace:    config.WorkspaceConfig{CreationEnabled: true},
		Issue:        testIssueConfig,
		Planning:     config.PlanningConfig{DeleteBatch: 1000, DeleteBudget: 45 * time.Second, FreezeInterval: time.Hour},
		Notification: config.NotificationConfig{DeleteBatch: 1000, DeleteBudget: 45 * time.Second},
		Navigation:   config.NavigationConfig{DeleteBatch: 1000, DeleteBudget: 45 * time.Second},
		Webhook:      config.WebhookConfig{AllowCIDRs: []string{"127.0.0.1/32"}, DeliveryEnabled: true, RetryDelays: slices.Repeat([]time.Duration{time.Second}, 5), DisableAfter: time.Minute, RelinkInterval: time.Hour, LogRetention: 720 * time.Hour, MaxPerWorkspace: 5},
		Audit:        config.AuditConfig{Retention: 720 * time.Hour},
		Files:        testFilesConfig(t),
		Log:          config.LogConfig{Level: "error", Format: "text"},
	}
}

// patientRequests configures the world of a test whose requests wait on
// purpose, behind rows it holds while it probes them or behind one another at
// a project's write gate. How long they wait is up to the machine and not what
// the test is about, so each limit that ends such a request ends it far past
// the wait: any one left at testConfig's few seconds fails the test on a busy
// machine. What a limit does when it ends a wait has tests of its own
// (lock_timeout_test.go, gate_test.go).
func patientRequests(cfg *config.Config) {
	const patience = 30 * time.Second
	cfg.Server.RequestTimeout, cfg.Server.WriteTimeout = patience, patience
	cfg.Database.LockTimeout, cfg.Issue.WriteGate.MaxWait = patience, patience
}

// buildApp wires the app, serving testWebUI, and closes it when the test ends.
func buildApp(t *testing.T, cfg config.Config, migrations fs.FS) *app {
	t.Helper()
	return buildAppLogging(t, cfg, migrations, slog.New(slog.DiscardHandler))
}

// buildAppLogging is buildApp logging to logger.
func buildAppLogging(t *testing.T, cfg config.Config, migrations fs.FS, logger *slog.Logger) *app {
	t.Helper()
	a, err := newApp(context.Background(), cfg, logger, migrations, testWebUI)
	if err != nil {
		t.Fatalf("newApp() error = %v", err)
	}
	closeAtEnd(t, a)
	return a
}

// closeAtEnd closes a when the test ends, and lets go of it: go test keeps a
// parallel test, its cleanups with it, until its parent has ended, and an app
// is 2 MiB, of which TestPermissionMatrix alone has thousands.
func closeAtEnd(t *testing.T, a *app) {
	t.Helper()
	t.Cleanup(func() {
		a.close()
		a = nil
	})
}

// startApp runs the app, serving testWebUI, until the test ends and returns
// its base URL once it answers /healthz. The cleanup checks that run shut
// down cleanly.
func startApp(t *testing.T, cfg config.Config, migrations fs.FS) string {
	t.Helper()
	return startAppLogging(t, cfg, migrations, slog.New(slog.DiscardHandler))
}

// startAppLogging is startApp logging to logger.
func startAppLogging(t *testing.T, cfg config.Config, migrations fs.FS, logger *slog.Logger) string {
	t.Helper()
	return runBuiltApp(t, buildAppLogging(t, cfg, migrations, logger))
}

func runBuiltApp(t *testing.T, a *app) string {
	t.Helper()
	base, _ := runBuiltAppWithStop(t, a)
	return base
}

func runBuiltAppWithStop(t *testing.T, a *app) (string, func()) {
	t.Helper()
	cfg := a.cfg
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() {
		defer close(done)
		done <- a.run(ctx)
	}()
	// Cleanups run last-in first-out: run stops before buildApp's close.
	var stopOnce sync.Once
	stop := func() {
		stopOnce.Do(func() {
			cancel()
			if err := <-done; err != nil {
				t.Errorf("run() = %v, want nil after cancel", err)
			}
		})
	}
	t.Cleanup(stop)

	for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline); time.Sleep(20 * time.Millisecond) {
		select {
		case err := <-done:
			t.Fatalf("run() returned early: %v", err)
		default:
		}
		addr, err := os.ReadFile(cfg.Server.AddrFile)
		if err != nil {
			continue
		}
		base := "http://" + string(addr)
		if resp, err := client.Get(base + "/healthz"); err == nil {
			_ = resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				return base, stop
			}
		}
	}
	t.Fatal("server did not become healthy")
	return "", stop
}

func getReadyz(t *testing.T, base string) (int, httpserver.Problem) {
	t.Helper()
	resp, err := client.Get(base + "/readyz")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	var p httpserver.Problem
	if resp.StatusCode != http.StatusOK {
		if err := json.NewDecoder(resp.Body).Decode(&p); err != nil {
			t.Fatalf("decode problem: %v", err)
		}
	}
	return resp.StatusCode, p
}

func TestReadyWhenAutoMigrateAppliedEverything(t *testing.T) {
	t.Parallel()
	base := startApp(t, testConfig(t, pgtest.NewEmptyDatabase(t), true), sampleMigrations)

	if status, p := getReadyz(t, base); status != http.StatusOK {
		t.Errorf("GET /readyz = %d %+v, want 200", status, p)
	}
}

func TestNotReadyWithPendingMigrations(t *testing.T) {
	t.Parallel()
	base := startApp(t, testConfig(t, pgtest.NewEmptyDatabase(t), false), sampleMigrations)

	status, p := getReadyz(t, base)
	if status != http.StatusServiceUnavailable || p.Code != httpserver.CodeNotReady || p.Detail != "migrations is not ready" {
		t.Errorf("GET /readyz = %d %+v, want 503 not_ready for migrations", status, p)
	}
}

func TestNotReadyWhenDatabaseIsUnavailable(t *testing.T) {
	t.Parallel()
	base := startApp(t, testConfig(t, unreachableDB, false), sampleMigrations)

	status, p := getReadyz(t, base)
	if status != http.StatusServiceUnavailable || p.Code != httpserver.CodeNotReady || p.Detail != "database is not ready" {
		t.Errorf("GET /readyz = %d %+v, want 503 not_ready for database", status, p)
	}
}

// newerDatabase is a database that a newer nerve has migrated: it has all of
// sampleMigrations and the migration 3.
func newerDatabase(t *testing.T) string {
	t.Helper()
	db := pgtest.NewEmptyDatabase(t)
	runCommand(t, db, migrateUp)
	if _, err := openPool(t, db).Exec(pgtest.Soon(t), "INSERT INTO goose_db_version (version_id, is_applied) VALUES (3, true)"); err != nil {
		t.Fatal(err)
	}
	return db
}

// nerve does not serve on a database that a newer nerve has migrated, whether
// or not it migrates at its start: it ends at once, before it listens, and
// says which version each has.
func TestRunRefusesANewerDatabase(t *testing.T) {
	t.Parallel()
	db := newerDatabase(t)
	for _, autoMigrate := range []bool{false, true} {
		cfg := testConfig(t, db, autoMigrate)
		// Bounded: should run succeed instead, it would serve until ctx is done.
		ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
		err := buildApp(t, cfg, sampleMigrations).run(ctx)
		cancel()
		if !errors.Is(err, postgres.ErrDatabaseNewer) || !strings.Contains(err.Error(), "migration 3") || !strings.Contains(err.Error(), "up to 2") {
			t.Errorf("auto_migrate %v: run() = %v, want it refused with both versions", autoMigrate, err)
		}
		if _, err := os.Stat(cfg.Server.AddrFile); !errors.Is(err, fs.ErrNotExist) {
			t.Errorf("auto_migrate %v: nerve listened: %v", autoMigrate, err)
		}
	}
}

// A nerve whose database a newer one migrates while it runs is ready no more.
func TestNotReadyOnceTheDatabaseIsNewer(t *testing.T) {
	t.Parallel()
	db := pgtest.NewEmptyDatabase(t)
	base := startApp(t, testConfig(t, db, true), sampleMigrations)
	if status, p := getReadyz(t, base); status != http.StatusOK {
		t.Fatalf("GET /readyz = %d %+v, want 200", status, p)
	}
	if _, err := openPool(t, db).Exec(pgtest.Soon(t), "INSERT INTO goose_db_version (version_id, is_applied) VALUES (3, true)"); err != nil {
		t.Fatal(err)
	}
	// /readyz gives an answer again for a second.
	status, p := getReadyz(t, base)
	for deadline := time.Now().Add(10 * time.Second); status == http.StatusOK && time.Now().Before(deadline); status, p = getReadyz(t, base) {
		time.Sleep(50 * time.Millisecond)
	}
	if status != http.StatusServiceUnavailable || p.Code != httpserver.CodeNotReady || p.Detail != "migrations is not ready" {
		t.Errorf("GET /readyz on a newer database = %d %+v, want 503 not_ready for migrations", status, p)
	}
}

// A database that accepts connections and answers none holds the start for
// versionCheckTimeout, not for as long as a connection may take: nerve then
// serves and says that it is not ready, as with one that refuses them.
func TestServesWhenTheDatabaseDoesNotAnswer(t *testing.T) {
	alone(t, timesItself)
	silent, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = silent.Close() })
	started := time.Now()
	base := startApp(t, testConfig(t, "postgres://nobody@"+silent.Addr().String()+"/nowhere?sslmode=disable", false), sampleMigrations)
	if took := time.Since(started); took > versionCheckTimeout+3*time.Second {
		t.Errorf("nerve served after %v, want about %v", took, versionCheckTimeout)
	}
	if status, p := getReadyz(t, base); status != http.StatusServiceUnavailable || p.Detail != "database is not ready" {
		t.Errorf("GET /readyz = %d %+v, want 503 not_ready for database", status, p)
	}
}

// A nerve that cannot read which version its database is at serves all the
// same, as without a database, but says that it has not made sure of it: one
// that a newer nerve has migrated may be behind that.
func TestAnUncheckedDatabaseVersionIsLogged(t *testing.T) {
	t.Parallel()
	migrated, emptied := pgtest.NewEmptyDatabase(t), pgtest.NewEmptyDatabase(t)
	runCommand(t, migrated, migrateUp)
	runCommand(t, emptied, migrateUp)
	if _, err := openPool(t, emptied).Exec(pgtest.Soon(t), "DELETE FROM goose_db_version"); err != nil {
		t.Fatal(err)
	}
	for _, tt := range []struct {
		name, db  string
		unchecked bool
	}{{"migrated", migrated, false}, {"unreachable", unreachableDB, true}, {"with no version left", emptied, true}} {
		var logs lockedBuffer
		startAppLogging(t, testConfig(t, tt.db, false), sampleMigrations, slog.New(slog.NewTextHandler(&logs, nil)))
		if got := strings.Contains(logs.String(), `level=WARN msg="database version not checked" error=`); got != tt.unchecked {
			t.Errorf("a database %s: its version said to be unchecked is %v, want %v; the log:\n%s", tt.name, got, tt.unchecked, logs.String())
		}
	}
}

func TestRunFailsWhenAutoMigrateFails(t *testing.T) {
	t.Parallel()
	a, err := newApp(context.Background(), testConfig(t, unreachableDB, true), slog.New(slog.DiscardHandler), sampleMigrations, testWebUI)
	if err != nil {
		t.Fatalf("newApp() error = %v", err)
	}
	defer a.close()
	// Bounded: should run succeed instead, it would serve until ctx is done.
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	if err := a.run(ctx); err == nil {
		t.Error("run() = nil, want the migration error")
	}
}

// database.url is masked as a whole in the configuration log, so newApp logs
// where the pool connects, as pgx parsed it, and never the password.
func TestNewAppLogsTheDatabaseTarget(t *testing.T) {
	t.Parallel()
	var logs bytes.Buffer
	cfg := testConfig(t, "postgres://nobody:secret@127.0.0.1:1/nowhere?password=secret;more", false)
	a, err := newApp(context.Background(), cfg, slog.New(slog.NewTextHandler(&logs, nil)), sampleMigrations, testWebUI)
	if err != nil {
		t.Fatalf("newApp() error = %v", err)
	}
	defer a.close()

	out := logs.String()
	if strings.Contains(out, "secret") {
		t.Errorf("log output leaks the password: %s", out)
	}
	if !strings.Contains(out, `msg="database pool created" host=127.0.0.1 port=1 database=nowhere user=nobody`) {
		t.Errorf("log output lacks the database target: %s", out)
	}
}

// Leaving either request worker out must fail independently of the declared kinds.
func TestNewAppCrawlJobCatalog(t *testing.T) {
	t.Parallel()
	if got := issue.EnqueuedKinds(); !slices.Equal(got, []string{"issue.crawl_link", "issue.delete_rows"}) {
		t.Fatalf("enqueued kinds=%v; want issue.crawl_link and issue.delete_rows", got)
	}
	pool, err := postgres.NewPool(t.Context(), config.DatabaseConfig{URL: unreachableDB, MaxConns: 1})
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	module := issue.New(issue.Deps{AttachmentReader: attachmentCounterOn(pool), AttachmentCounter: attachmentCounterOn(pool), AttachmentCatalog: attachmentCounterOn(pool), Pool: pool, AutoArchiveInterval: time.Hour, TrimVersionsInterval: time.Hour, DeleteBatch: 1000, DeleteBudget: 45 * time.Second, RuntimeNow: time.Now, Logger: slog.New(slog.DiscardHandler)})
	definitions := module.Jobs()
	var periodic int
	for _, job := range definitions {
		if job.Periodic != nil {
			periodic++
			if job.Periodic.Args.Kind() == "issue.crawl_link" {
				t.Fatal("crawl must not have a periodic schedule")
			}
		}
	}
	if periodic != 2 {
		t.Fatalf("periodic jobs=%d; want archival and retention", periodic)
	}
	_, err = jobs.New(pool, jobs.Config{Queues: map[string]int{river.QueueDefault: 1, "periodic": 1}, Logger: slog.New(slog.DiscardHandler)}, definitions, []string{"issue.crawl_link", "issue.delete_rows"})
	if err != nil {
		t.Fatalf("module request worker registration: %v", err)
	}
}

// Constructor failure must take the same bounded resource cleanup path as
// failures of the other server components, before any network work starts.
func TestNewAppOutboundFailureClosesPool(t *testing.T) {
	t.Parallel()
	var logs bytes.Buffer
	cfg := testConfig(t, unreachableDB, false)
	cfg.Outbound.AllowCIDRs = []string{"broken"}
	a, err := newApp(t.Context(), cfg, slog.New(slog.NewTextHandler(&logs, nil)), sampleMigrations, testWebUI)
	if a != nil {
		defer a.close()
	}
	if a != nil || err == nil || errors.Unwrap(err) == nil || !strings.Contains(err.Error(), "outbound.allow_cidrs") {
		t.Fatalf("newApp=%v err=%v; want wrapped outbound construction failure", a, err)
	}
	if !strings.Contains(logs.String(), "database pool created") || !strings.Contains(logs.String(), "database pool closed") {
		t.Fatalf("failure did not close its pool: %s", logs.String())
	}
}
