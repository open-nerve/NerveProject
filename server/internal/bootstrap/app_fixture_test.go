package bootstrap

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"testing/fstest"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	issuepostgres "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres"
	riveradapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/river"
	issueapp "github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock/clocktest"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// Reading the run result twice used to strand cleanup after a startup failure.
// A child test lets the real Fatal/cleanup path finish without failing its parent.
func TestAppFixtureStartupFailureClosesResources(t *testing.T) {
	t.Parallel()
	const child = "NERVE_TEST_STARTUP_FAILURE_CHILD"
	if os.Getenv(child) == "1" {
		cfg := testConfig(t, unreachableDB, false)
		cfg.Server.Addr = "127.0.0.1:-1"
		startAppLogging(t, cfg, sampleMigrations, slog.New(slog.NewTextHandler(os.Stdout, nil)))
		t.Fatal("invalid listen address unexpectedly started")
	}
	executable, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, executable, "-test.run=^TestAppFixtureStartupFailureClosesResources$", "-test.timeout=5s", "-test.v")
	cmd.Env = append(os.Environ(), child+"=1")
	output, err := cmd.CombinedOutput()
	var exit *exec.ExitError
	if ctx.Err() != nil || !errors.As(err, &exit) || exit.ExitCode() != 1 {
		t.Fatalf("startup failure did not finish as a normal failed test: %v\n%s", err, output)
	}
	for _, required := range []string{"run() returned early:", "database pool closed"} {
		if !strings.Contains(string(output), required) {
			t.Fatalf("startup failure lost its diagnostic or resource cleanup (%s):\n%s", required, output)
		}
	}
}

// sampleMigrations are two probe tables, for the tests of how the app applies
// and reports migrations, whatever the production set holds.
var sampleMigrations = fstest.MapFS{
	"00001_probe_create_widgets.sql": {Data: []byte("-- +goose Up\nCREATE TABLE widgets (id bigint);\n-- +goose Down\nDROP TABLE widgets;\n")},
	"00002_probe_create_gadgets.sql": {Data: []byte("-- +goose Up\nCREATE TABLE gadgets (id bigint);\n-- +goose Down\nDROP TABLE gadgets;\n")},
}

// testWebUI stands in for the built frontend, so tests do not depend on make
// build: index.html and one of Vite's content-hashed assets.
const testIndexHTML = "<!doctype html><title>Nerve test</title>"

var testWebUI = fstest.MapFS{
	"index.html": {Data: []byte(testIndexHTML)},
	testAsset:    {Data: []byte("export {};\n")},
}

const unreachableDB = "postgres://nobody@127.0.0.1:1/nowhere"

// testDatabaseConfig are the timeouts of the tests' transactions, the apps'
// (testConfig) and those a test begins itself: the lock timeout is under
// testConfig's request timeout. It is a test-only value, which configuration
// loading would refuse, the write gate's max_wait (testIssueConfig) and it
// together not being under the request timeout; the test worlds'
// configurations are never validated.
var testDatabaseConfig = config.DatabaseConfig{CommitTimeout: 2 * time.Second, LockTimeout: 4 * time.Second}

// testCleanupConfig is the background deletions' configuration of the tests'
// apps: the defaults, but the purge hourly.
var testCleanupConfig = config.CleanupConfig{PurgeAfter: 60 * 24 * time.Hour, PurgeInterval: time.Hour, PurgeBatch: 1000, DeleteBatch: 1000, DeleteBudget: 45 * time.Second, ExpireLogsInterval: time.Hour, ExpireLogsBatch: 1000, ExpireLogsBudget: 30 * time.Second}

// testConfig listens on a port the system picks and reports it through
// server.addr_file. Password hashing is cheap: the tests hash many times.
// Every periodic interval is an hour or more: the app runs no schedule that
// its test does not ask for (idleSchedules). The webhook keys take the test
// profile's values (M8 P2c spec §2.3, re-106 I4). The pool has a connection
// for each job worker and requestConns for the requests, what
// warnIfPoolSmall wants and the default is (database.max_conns): with fewer,
// a request of a test waits for whatever jobs an earlier one of it left
// behind. One that is of a small pool sets its own.
func testConfig(t *testing.T, dbURL string, autoMigrate bool) config.Config {
	t.Helper()
	jobs := config.JobsConfig{DefaultWorkers: 10, PeriodicWorkers: 4, WebhookWorkers: 5, ShutdownTimeout: 5 * time.Second}
	return config.Config{
		Env: config.EnvTest,
		MCP: config.MCPConfig{RecoveryInterval: time.Hour},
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
		Database: config.DatabaseConfig{URL: dbURL, MaxConns: int32(jobs.DefaultWorkers + jobs.PeriodicWorkers + jobs.WebhookWorkers + requestConns), AutoMigrate: autoMigrate,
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
		Cleanup:   testCleanupConfig,
		Jobs:      jobs,
		Workspace: config.WorkspaceConfig{CreationEnabled: true},
		Issue:     testIssueConfig,
		Planning:  config.PlanningConfig{FreezeInterval: time.Hour},
		Webhook:   config.WebhookConfig{AllowCIDRs: []string{"127.0.0.1/32"}, DeliveryEnabled: true, RetryDelays: slices.Repeat([]time.Duration{time.Second}, 5), DisableAfter: time.Minute, RelinkInterval: time.Hour, LogRetention: 720 * time.Hour, MaxPerWorkspace: 5},
		Audit:     config.AuditConfig{Retention: 720 * time.Hour},
		Files:     testFilesConfig(t),
		Log:       config.LogConfig{Level: "error", Format: "text"},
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

// runBuiltAppWithStop runs a, with the schedules its test asks for alone
// (idleSchedules).
func runBuiltAppWithStop(t *testing.T, a *app) (string, func()) {
	t.Helper()
	idleSchedules(t, a.cfg)
	return runAsItIs(t, a)
}

func runAsItIs(t *testing.T, a *app) (string, func()) {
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

// testKeyPEM is an Ed25519 key made by `openssl genpkey -algorithm ed25519`
// for these tests only.
const testKeyPEM = "-----BEGIN PRIVATE KEY-----\n" +
	"MC4CAQAwBQYDK2VwBCIEIGqen6oN2FFQjS+yPQPHLVBIW0B2O9faCmNwftOWxqyE\n" +
	"-----END PRIVATE KEY-----\n"

func writeFile(t *testing.T, content string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "key.pem")
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func clockAt(at time.Time) *collaborationClock { return &collaborationClock{fixed: clocktest.At(at)} }

func newIssueWorldOnRequests(t *testing.T, dbURL string, pool *pgxpool.Pool, configure func(*config.Config), requests *requestQueries) issueWorld {
	t.Helper()
	contract := apitest.Load(t)
	cfg := testConfig(t, dbURL, false)
	configure(&cfg)
	base := ""
	if requests == nil {
		base = startApp(t, cfg, migrations.FS())
	} else {
		base = startObservedApp(t, cfg, requests)
	}
	w := issueWorld{requests: requests, contract: contract, base: base, pool: pool, tokens: map[string]string{},
		ids: map[string]uuid.UUID{}}
	return prepareIssueWorld(t, w)
}

// testIssueConfig is the work-item side's configuration of the tests'
// apps: the write gate's defaults.
var testIssueConfig = config.IssueConfig{AutoArchiveInterval: 24 * time.Hour, TrimVersionsInterval: 24 * time.Hour, WriteGate: config.WriteGateConfig{PerProject: 2, MaxWait: 2 * time.Second, MaxQueue: 64}}

// lockedBuffer collects the log lines that the app's goroutines write.
type lockedBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (b *lockedBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.Write(p)
}

func (b *lockedBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.String()
}

// Only explicitly registered request IDs are observed. The tracer retains the
// statements' names, but no parameters or credentials; background queries have
// no identity.
type requestQueries struct {
	appPool *pgxpool.Pool
	mu      sync.Mutex
	byID    map[string]*requestProbe
}

func (r *requestQueries) new() *requestProbe {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.byID == nil {
		r.byID = map[string]*requestProbe{}
	}
	p := &requestProbe{id: uuid.NewV7().String(), waitTimeout: 5 * time.Second}
	r.byID[p.id] = p
	return p
}

func (r *requestQueries) lookup(id string) *requestProbe {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.byID[id]
}

func (r *requestQueries) observe(req *http.Request) *requestProbe {
	p := r.new()
	req.Header.Set(httpserver.HeaderRequestID, p.id)
	return p
}

func (r *requestQueries) forRequest(req *http.Request) *requestProbe {
	return r.lookup(req.Header.Get(httpserver.HeaderRequestID))
}

func (r *requestQueries) pool(ctx context.Context, cfg config.DatabaseConfig) (*pgxpool.Pool, error) {
	source, err := postgres.NewPool(ctx, cfg)
	if err != nil {
		return nil, err
	}
	pc := source.Config()
	source.Close()
	if pc.MinConns != 0 || pc.MinIdleConns != 0 || pc.ConnConfig.Tracer != nil {
		return nil, fmt.Errorf("observed app requires a lazy pool without an existing tracer")
	}
	// Installed before any connection can be borrowed from the returned pool.
	pc.ConnConfig.Tracer = requestQueryTracer{requests: r}
	pool, err := pgxpool.NewWithConfig(ctx, pc)
	if err == nil {
		r.appPool = pool
	}
	return pool, err
}

func startObservedApp(t *testing.T, cfg config.Config, r *requestQueries) string {
	t.Helper()
	a, err := newAppWith(t.Context(), cfg, slog.New(slog.DiscardHandler), migrations.FS(), testWebUI, appFactories{pool: r.pool, assets: newAssets})
	if err != nil {
		t.Fatal(err)
	}
	closeAtEnd(t, a)
	return runBuiltApp(t, a)
}

func newObservedIssueWorld(t *testing.T) issueWorld {
	t.Helper()
	return newObservedIssueWorldWith(t, func(*config.Config) {})
}

func newObservedIssueWorldWith(t *testing.T, configure func(*config.Config)) issueWorld {
	t.Helper()
	url := pgtest.NewDatabase(t)
	return newIssueWorldOnRequests(t, url, openPool(t, url), configure, &requestQueries{})
}

// Run the real trim worker with the raw JobTx, while exposing only its own PID.
func observedTrim(t *testing.T, pool *pgxpool.Pool, release func()) (*requestProbe, func()) {
	t.Helper()
	ports := project.Provide(pool)
	probe := &requestProbe{TxManager: newTransactions(pool, testDatabaseConfig).jobs}
	uc := issueapp.NewTrimVersions(issueapp.TrimVersionsDeps{Projects: newIssueProjects(ports), Gate: newIssueProjects(ports), Rows: issuepostgres.New(pool), Tx: probe})
	collect := requestBackground(t, func() error { return riveradapter.NewTrimVersionsWorker(uc).Work(context.Background(), nil) }, release)
	return probe, collect
}

// splitRoles is a database whose tables belong to an owner role that ran the
// migrations and then deploy/runtime-grants.sql, and a login role in
// nerve_runtime to serve with.
type splitRoles struct {
	owner      *pgxpool.Pool // the owner of the tables
	server     *pgxpool.Pool // the login role nerve serves with
	serverName string
	serverURL  string
}

func newSplitRoles(t *testing.T) splitRoles {
	t.Helper()
	ctx := context.Background()
	adminURL := pgtest.NewEmptyDatabase(t)
	admin := openPool(t, adminURL)
	u, err := url.Parse(adminURL)
	if err != nil {
		t.Fatal(err)
	}
	db := strings.TrimPrefix(u.Path, "/")
	// The roles belong to the cluster, which the tests of this binary share: named after the database, which
	// is new; nerve_runtime once.
	ownerName, serverName := db+"_owner", db+"_server"
	for _, sql := range []string{
		"CREATE ROLE " + pgx.Identifier{ownerName}.Sanitize() + " LOGIN PASSWORD 'owner'",
		"ALTER DATABASE " + pgx.Identifier{db}.Sanitize() + " OWNER TO " + pgx.Identifier{ownerName}.Sanitize(),
		"DO $$ BEGIN CREATE ROLE nerve_runtime NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$",
		"CREATE ROLE " + pgx.Identifier{serverName}.Sanitize() + " LOGIN PASSWORD 'server' IN ROLE nerve_runtime",
	} {
		if _, err := admin.Exec(ctx, sql); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
	as := func(name, password string) string {
		v := *u
		v.User = url.UserPassword(name, password)
		return v.String()
	}
	owner := openPool(t, as(ownerName, "owner"))
	m, err := postgres.NewMigrator(owner, migrations.FS())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = m.Close() })
	if _, err := m.Up(ctx); err != nil {
		t.Fatalf("migrate as the owner: %v", err)
	}
	applyRuntimeGrants(t, owner)
	serverURL := as(serverName, "server")
	return splitRoles{owner: owner, server: openPool(t, serverURL), serverName: serverName, serverURL: serverURL}
}

func (w issueWorld) observe(req *http.Request) *requestProbe { return w.requests.observe(req) }
