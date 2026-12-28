// Package pgtest gives integration tests their own PostgreSQL database, a
// way to wait until a statement there waits for a lock, and a deadline for
// the test's own statements meanwhile (Soon). Only test code may import it
// (enforced by internal/archtest).
//
// The first call in a test binary starts one PostgreSQL container, shared by
// every test of that package, and migrates a template database with the
// production migrations. Each test then gets a copy made with
// CREATE DATABASE ... TEMPLATE, dropped when the test ends. The container is
// removed by the testcontainers reaper (Ryuk) after the test binary exits.
package pgtest

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/moby/moby/api/types/container"
	"github.com/moby/moby/api/types/network"
	"github.com/testcontainers/testcontainers-go"
	tcpostgres "github.com/testcontainers/testcontainers-go/modules/postgres"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/containertest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// image is the PostgreSQL image, the same as the development database.
const image = "postgres:18.6"

const templateDB = "nerve_template"

// atOnce is how many databases tests may be creating and dropping at once,
// as many as bootstrap's tests run beside one another (its parallelTests).
// maxConnections is the server's limit, over PostgreSQL's own 100, which those
// tests' apps and pools could reach together: bootstrap's
// TestTheServerHasAConnectionForEachParallelTest holds it to what they open.
const atOnce, maxConnections = 8, 300

// shared is the one container of this test binary, started on first use.
// A package-level singleton is inherent to "one container per test binary";
// pgtest is test-only code.
var shared = sync.OnceValues(startCluster)

type cluster struct {
	admin   *pgxpool.Pool // connected to the maintenance database "postgres"
	base    url.URL       // URL of "postgres"; per-test URLs swap the path
	counter atomic.Int64
}

// NewDatabase returns the URL of a new database with every production
// migration applied. The database is dropped when the test ends. Under
// go test -short the test is skipped instead.
func NewDatabase(t testing.TB) string {
	return newDatabase(t, templateDB)
}

// NewEmptyDatabase returns the URL of a new database without any migration,
// for tests that bring their own schema, such as the migrator's.
func NewEmptyDatabase(t testing.TB) string {
	return newDatabase(t, "template0")
}

// NewDatabaseFrom returns the URL of a new database copied from prepared, a
// database of this package that the test has filled, so that data prepared
// once serves every case that writes (M3 design 9.2). Nobody may be
// connected to prepared while it is copied: close its pools first. The copy
// is dropped when the test ends.
func NewDatabaseFrom(t testing.TB, prepared string) string {
	t.Helper()
	u, err := url.Parse(prepared)
	if err != nil {
		t.Fatalf("pgtest: %v", err)
	}
	return newDatabase(t, strings.TrimPrefix(u.Path, "/"))
}

func newDatabase(t testing.TB, template string) string {
	t.Helper()
	if testing.Short() {
		t.Skip("integration test: needs Docker")
	}
	c, err := shared()
	if err != nil {
		t.Fatalf("pgtest: %v", err)
	}
	name := fmt.Sprintf("test_%d", c.counter.Add(1))
	// The default strategy writes the whole copy to the WAL as well, which
	// takes twice as long once several are made at once. FILE_COPY's price, a
	// checkpoint before and after, is low on a server that never syncs.
	create := "CREATE DATABASE " + pgx.Identifier{name}.Sanitize() + " TEMPLATE " + pgx.Identifier{template}.Sanitize() + " STRATEGY FILE_COPY"
	if _, err := c.admin.Exec(context.Background(), create); err != nil {
		t.Fatalf("pgtest: create database: %v", err)
	}
	t.Cleanup(func() {
		drop := "DROP DATABASE " + pgx.Identifier{name}.Sanitize() + " WITH (FORCE)"
		if _, err := c.admin.Exec(context.Background(), drop); err != nil {
			t.Errorf("pgtest: drop database %s: %v", name, err)
		}
	})
	return c.url(name)
}

func (c *cluster) url(database string) string {
	u := c.base
	u.Path = "/" + database
	return u.String()
}

func startCluster() (*cluster, error) {
	return startClusterWith()
}

func startClusterWith(options ...testcontainers.ContainerCustomizer) (_ *cluster, startupErr error) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	options = append([]testcontainers.ContainerCustomizer{
		tcpostgres.WithDatabase("postgres"),
		tcpostgres.BasicWaitStrategies(),
		testcontainers.WithCmdArgs("-c", "max_connections="+strconv.Itoa(maxConnections)),
	}, options...)
	container, err := containertest.StartPublished(func(port int) (*tcpostgres.PostgresContainer, error) {
		return tcpostgres.Run(ctx, image, append([]testcontainers.ContainerCustomizer{publishedOn(port)}, options...)...)
	})
	var admin *pgxpool.Pool
	defer func() {
		if startupErr == nil {
			return
		}
		if admin != nil {
			admin.Close()
		}
		if container != nil {
			// Startup may have exhausted ctx. Cleanup owns a fresh bounded
			// context, and a failed cleanup must not hide the original cause.
			cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 20*time.Second)
			defer cleanupCancel()
			if err := container.Terminate(cleanupCtx); err != nil {
				startupErr = errors.Join(startupErr, fmt.Errorf("remove failed test container: %w", err))
			}
		}
	}()
	if err != nil {
		return nil, fmt.Errorf("start %s container (is Docker running?): %w", image, err)
	}
	raw, err := container.ConnectionString(ctx, "sslmode=disable")
	if err != nil {
		return nil, fmt.Errorf("container address: %w", err)
	}
	base, err := url.Parse(raw)
	if err != nil {
		return nil, fmt.Errorf("container address: %w", err)
	}
	admin, err = postgres.NewPool(ctx, config.DatabaseConfig{URL: raw, MaxConns: atOnce})
	if err != nil {
		return nil, err
	}
	c := &cluster{admin: admin, base: *base}
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+templateDB); err != nil {
		return nil, fmt.Errorf("create template database: %w", err)
	}
	if err := migrate(ctx, c.url(templateDB)); err != nil {
		return nil, fmt.Errorf("migrate template database: %w", err)
	}
	return c, nil
}

// publishedOn publishes the container's 5432/tcp on the host port given
// (containertest.StartPublished), not on one Docker picks.
func publishedOn(port int) testcontainers.CustomizeRequestOption {
	return testcontainers.WithHostConfigModifier(func(h *container.HostConfig) {
		h.PortBindings = network.PortMap{network.MustParsePort("5432/tcp"): {{HostPort: strconv.Itoa(port)}}}
	})
}

// migrate applies the production migrations, then closes every connection:
// CREATE DATABASE ... TEMPLATE needs a template nobody is connected to.
func migrate(ctx context.Context, dbURL string) error {
	pool, err := postgres.NewPool(ctx, config.DatabaseConfig{URL: dbURL, MaxConns: 2})
	if err != nil {
		return err
	}
	defer pool.Close()
	m, err := postgres.NewMigrator(pool, migrations.FS())
	if err != nil {
		return err
	}
	defer func() { _ = m.Close() }()
	_, err = m.Up(ctx)
	return err
}
