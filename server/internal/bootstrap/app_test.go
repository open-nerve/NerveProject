package bootstrap

import (
	"bytes"
	"context"
	"errors"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

const testAsset = "assets/index-1a2b3c4d.js"

// roomy is a rate no test here reaches; the tests of a limit set their own.
var roomy = config.BucketConfig{PerMinute: 600000, Burst: 100000}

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
	base, _ := runAsItIs(t, buildApp(t, testConfig(t, "postgres://nobody@"+silent.Addr().String()+"/nowhere?sslmode=disable", false), sampleMigrations))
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

// A nerve that started without reading its database's version works no job in
// it until it has: here the database, unreachable as nerve starts, turns out
// to be newer, and /readyz says so. Once the newer nerve's migration is gone,
// as when the backup taken before the upgrade is back, the jobs start.
func TestNoJobIsWorkedInADatabaseWhoseVersionIsNotChecked(t *testing.T) {
	t.Parallel()
	db := pgtest.NewDatabase(t)
	assertions := openPool(t, db)
	if _, err := assertions.Exec(pgtest.Soon(t), "INSERT INTO goose_db_version (version_id, is_applied) VALUES (99999, true)"); err != nil {
		t.Fatal(err)
	}
	var reachable atomic.Bool
	pool := func(ctx context.Context, cfg config.DatabaseConfig) (*pgxpool.Pool, error) {
		source, err := postgres.NewPool(ctx, cfg)
		if err != nil {
			return nil, err
		}
		defer source.Close()
		pc := source.Config()
		dial := pc.ConnConfig.DialFunc
		pc.ConnConfig.DialFunc = func(ctx context.Context, network, addr string) (net.Conn, error) {
			if !reachable.Load() {
				return nil, errors.New("the database is unreachable")
			}
			return dial(ctx, network, addr)
		}
		return pgxpool.NewWithConfig(ctx, pc)
	}
	var logs lockedBuffer
	a, err := newAppWith(t.Context(), testConfig(t, db, false), slog.New(slog.NewTextHandler(&logs, nil)), migrations.FS(), testWebUI,
		appFactories{pool: pool, assets: newAssets})
	if err != nil {
		t.Fatal(err)
	}
	closeAtEnd(t, a)
	base := runBuiltApp(t, a)
	reachable.Store(true)

	logged := func(what string) func(context.Context) bool {
		return func(context.Context) bool { return strings.Contains(logs.String(), what) }
	}
	requestEventuallyWithin(t, "an attempt to start the jobs on the newer database", 10*time.Second, logged(postgres.ErrDatabaseNewer.Error()))
	requestEventuallyWithin(t, "/readyz to say that the database is newer", 10*time.Second, func(context.Context) bool {
		status, p := getReadyz(t, base)
		return status == http.StatusServiceUnavailable && p.Detail == "migrations is not ready"
	})
	const started = `msg="jobs started"`
	if logged(started)(t.Context()) {
		t.Errorf("the jobs started on a newer database:\n%s", logs.String())
	}
	if _, err := assertions.Exec(pgtest.Soon(t), "DELETE FROM goose_db_version WHERE version_id = 99999"); err != nil {
		t.Fatal(err)
	}
	requestEventuallyWithin(t, "the jobs' start", 10*time.Second, logged(started))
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
