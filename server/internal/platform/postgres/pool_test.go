package postgres_test

import (
	"context"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// pgx returns timestamptz in time.Local by default; the pool returns UTC.
func TestPoolScansTimestamptzInUTC(t *testing.T) {
	pool := newPool(t, pgtest.NewEmptyDatabase(t))
	var got time.Time

	err := pool.QueryRow(context.Background(), "SELECT '2026-09-25 18:00:00+08'::timestamptz").Scan(&got)

	want := time.Date(2026, 9, 25, 10, 0, 0, 0, time.UTC)
	if err != nil || got.Location() != time.UTC || !got.Equal(want) {
		t.Errorf("scanned %v (%v), want %v in UTC", got, err, want)
	}
}

func TestNewPoolAppliesMaxConns(t *testing.T) {
	pool, err := postgres.NewPool(context.Background(), config.DatabaseConfig{
		URL:      "postgres://nerve:secret@127.0.0.1:1/nerve",
		MaxConns: 3,
	})
	if err != nil {
		t.Fatalf("NewPool() error = %v", err)
	}
	defer pool.Close()
	if got := pool.Config().MaxConns; got != 3 {
		t.Errorf("MaxConns = %d, want 3", got)
	}
}

// pgx quotes the connection string in its parse error and masks the password
// only on a best-effort basis, e.g. not in the legal key/value form
// "password = secret"; NewPool shows none of that text, whether the string is
// malformed or names a file that cannot be read.
func TestNewPoolRejectsUnusableURLWithoutLeakingPassword(t *testing.T) {
	const want = "database.url: pgx cannot use it; check its syntax, the files it names (sslrootcert, sslcert, sslkey) " +
		"and any PG* environment variables (details not shown, as they may contain the password)"
	for _, url := range []string{
		"postgres://nerve:secret@localhost:notaport/nerve",
		"host=localhost port=1 password = secret sslmode=bogus",
		`host=localhost password=sec\ secret sslmode=bogus`,
		"postgres://nerve:secret@localhost/nerve?sslmode=verify-full&sslrootcert=/nonexistent/ca.pem",
	} {
		_, err := postgres.NewPool(context.Background(), config.DatabaseConfig{URL: url, MaxConns: 1})
		if err == nil || err.Error() != want || strings.Contains(err.Error(), "secret") {
			t.Errorf("NewPool(%q) error = %v, want %q", url, err, want)
		}
	}
}

func TestPoolForcesListRuntimeParams(t *testing.T) {
	u, err := url.Parse(pgtest.NewEmptyDatabase(t))
	if err != nil {
		t.Fatal(err)
	}
	params := u.Query()
	params.Set("jit", "on")
	params.Set("plan_cache_mode", "auto")
	params.Set("application_name", "list-runtime-params-test")
	u.RawQuery = params.Encode()
	pool := newPool(t, u.String())
	ctx := context.Background()

	first, err := pool.Acquire(ctx)
	if err != nil {
		t.Fatalf("acquire first connection: %v", err)
	}
	defer first.Release()
	second, err := pool.Acquire(ctx)
	if err != nil {
		t.Fatalf("acquire second connection: %v", err)
	}
	defer second.Release()

	for i, conn := range []*pgxpool.Conn{first, second} {
		var jit, planCacheMode, applicationName string
		var scanned time.Time
		err := conn.QueryRow(ctx, `SELECT current_setting('jit'), current_setting('plan_cache_mode'),
			current_setting('application_name'), '2026-09-25 18:00:00+08'::timestamptz`).Scan(
			&jit, &planCacheMode, &applicationName, &scanned)
		if err != nil {
			t.Fatalf("connection %d: read runtime parameters and timestamp: %v", i+1, err)
		}
		if jit != "off" {
			t.Errorf("connection %d: jit = %q, want off", i+1, jit)
		}
		if planCacheMode != "force_custom_plan" {
			t.Errorf("connection %d: plan_cache_mode = %q, want force_custom_plan", i+1, planCacheMode)
		}
		if applicationName != "list-runtime-params-test" {
			t.Errorf("connection %d: application_name = %q, want list-runtime-params-test", i+1, applicationName)
		}
		want := time.Date(2026, 9, 25, 10, 0, 0, 0, time.UTC)
		if scanned.Location() != time.UTC || !scanned.Equal(want) {
			t.Errorf("connection %d: scanned %v, want %v in UTC", i+1, scanned, want)
		}
	}
}

// A deployer can set jit and plan_cache_mode on the database and on the
// login role in it; the pool's own values still hold, since its startup
// packet carries them (RuntimeParams) and that outranks both (M8 P7b spec
// §2.3, M4-03). pg_settings.source tells where each value came from: a plain
// connection reads the database's and the role's ("database", "database
// user"), the pool's connections their own ("client").
func TestPoolKeepsListRuntimeParamsOverDatabaseAndRoleSettings(t *testing.T) {
	dbURL := pgtest.NewEmptyDatabase(t)
	ctx := context.Background()
	admin := connect(t, dbURL) // the login role is pgtest's superuser
	database := pgx.Identifier{admin.Config().Database}.Sanitize()
	role := pgx.Identifier{admin.Config().User}.Sanitize()
	// IN DATABASE keeps the role's setting off the other tests' databases.
	// Dropping the database drops both settings as well; reset them anyway,
	// so that nothing set here outlives the test.
	t.Cleanup(func() {
		for _, sql := range []string{
			"ALTER ROLE " + role + " IN DATABASE " + database + " RESET plan_cache_mode",
			"ALTER DATABASE " + database + " RESET jit",
		} {
			if _, err := admin.Exec(ctx, sql); err != nil {
				t.Errorf("%s: %v", sql, err)
			}
		}
	})
	for _, sql := range []string{
		"ALTER DATABASE " + database + " SET jit = on",
		"ALTER ROLE " + role + " IN DATABASE " + database + " SET plan_cache_mode = force_generic_plan",
	} {
		if _, err := admin.Exec(ctx, sql); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}

	type sourced struct{ setting, source string }
	params := []struct {
		name          string
		plain, pooled sourced
	}{
		{"jit", sourced{"on", "database"}, sourced{"off", "client"}},
		{"plan_cache_mode", sourced{"force_generic_plan", "database user"}, sourced{"force_custom_plan", "client"}},
	}
	read := func(q interface {
		QueryRow(context.Context, string, ...any) pgx.Row
	}, name string) sourced {
		t.Helper()
		var got sourced
		if err := q.QueryRow(ctx, "SELECT setting, source FROM pg_settings WHERE name = $1", name).Scan(&got.setting, &got.source); err != nil {
			t.Fatalf("read %s from pg_settings: %v", name, err)
		}
		return got
	}

	// The control: a new session without the pool gets both settings.
	plain := connect(t, dbURL)
	for _, p := range params {
		if got := read(plain, p.name); got != p.plain {
			t.Fatalf("control, a connection without the pool: %s = %q from %q, want %q from %q",
				p.name, got.setting, got.source, p.plain.setting, p.plain.source)
		}
	}

	pool := newPool(t, dbURL)
	first, err := pool.Acquire(ctx)
	if err != nil {
		t.Fatalf("acquire first connection: %v", err)
	}
	defer first.Release()
	second, err := pool.Acquire(ctx)
	if err != nil {
		t.Fatalf("acquire second connection: %v", err)
	}
	defer second.Release()
	for i, conn := range []*pgxpool.Conn{first, second} {
		for _, p := range params {
			if got := read(conn, p.name); got != p.pooled {
				t.Errorf("pool connection %d: %s = %q from %q, want %q from %q",
					i+1, p.name, got.setting, got.source, p.pooled.setting, p.pooled.source)
			}
		}
	}
}

// connect opens one connection without the pool, closed when the test ends.
func connect(t *testing.T, url string) *pgx.Conn {
	t.Helper()
	conn, err := pgx.Connect(context.Background(), url)
	if err != nil {
		t.Fatalf("connect without the pool: %v", err)
	}
	t.Cleanup(func() { _ = conn.Close(context.Background()) })
	return conn
}
