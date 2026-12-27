package bootstrap

import (
	"bytes"
	"context"
	"errors"
	"io"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

func runCommand(t *testing.T, dbURL string, cmd migrationCommand) string {
	t.Helper()
	var out bytes.Buffer
	if err := runMigration(context.Background(), testConfig(t, dbURL, false), sampleMigrations, &out, cmd); err != nil {
		t.Fatalf("command error = %v", err)
	}
	return out.String()
}

func TestMigrateCommandsOutput(t *testing.T) {
	t.Parallel()
	db := pgtest.NewEmptyDatabase(t)

	status := runCommand(t, db, migrateStatus)
	wantPending := "VERSION  STATE    APPLIED AT  SOURCE\n" +
		"1        pending  -           00001_probe_create_widgets.sql\n" +
		"2        pending  -           00002_probe_create_gadgets.sql\n"
	if status != wantPending {
		t.Errorf("status before up:\n%s\nwant:\n%s", status, wantPending)
	}

	if got, want := runCommand(t, db, migrateUp), "applied 00001_probe_create_widgets.sql\napplied 00002_probe_create_gadgets.sql\n"; got != want {
		t.Errorf("up = %q, want %q", got, want)
	}
	if got, want := runCommand(t, db, migrateUp), "no pending migrations\n"; got != want {
		t.Errorf("second up = %q, want %q", got, want)
	}

	applied := regexp.MustCompile(`^VERSION +STATE +APPLIED AT +SOURCE\n` +
		`1 +applied +\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ +00001_probe_create_widgets\.sql\n` +
		`2 +applied +\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ +00002_probe_create_gadgets\.sql\n$`)
	if status := runCommand(t, db, migrateStatus); !applied.MatchString(status) {
		t.Errorf("status after up:\n%s", status)
	}

	if got, want := runCommand(t, db, migrateDown), "rolled back 00002_probe_create_gadgets.sql\n"; got != want {
		t.Errorf("down = %q, want %q", got, want)
	}
	runCommand(t, db, migrateDown)
	if got, want := runCommand(t, db, migrateDown), "no applied migrations to roll back\n"; got != want {
		t.Errorf("down with nothing applied = %q, want %q", got, want)
	}
}

func TestMigrateUpReportsMigrationsAppliedBeforeAFailure(t *testing.T) {
	t.Parallel()
	files := fstest.MapFS{
		"00001_probe_create_widgets.sql": sampleMigrations["00001_probe_create_widgets.sql"],
		"00002_probe_broken.sql":         {Data: []byte("-- +goose Up\nCREATE TABLE broken (;\n")},
	}
	var out bytes.Buffer

	err := runMigration(context.Background(), testConfig(t, pgtest.NewEmptyDatabase(t), false), files, &out, migrateUp)

	if err == nil {
		t.Error("migrate up error = nil, want the failing migration's error")
	}
	if got, want := out.String(), "applied 00001_probe_create_widgets.sql\n"; got != want {
		t.Errorf("migrate up output = %q, want %q", got, want)
	}
}

// migrate up does not take a database that a newer nerve has migrated for one
// with nothing to apply, nor migrate down for one it can roll back. migrate
// status lists the migrations this nerve knows, and says that the database is
// past them.
func TestMigrateOnANewerDatabase(t *testing.T) {
	t.Parallel()
	cfg := testConfig(t, newerDatabase(t), false)
	for name, command := range map[string]migrationCommand{"up": migrateUp, "down": migrateDown, "down in prod": refuseMigrateDown} {
		var out bytes.Buffer
		if err := runMigration(t.Context(), cfg, sampleMigrations, &out, command); !errors.Is(err, postgres.ErrDatabaseNewer) || out.Len() != 0 {
			t.Errorf("migrate %s = %v, printed %q; want it refused, and nothing printed", name, err, out.String())
		}
	}
	var out bytes.Buffer
	err := runMigration(t.Context(), cfg, sampleMigrations, &out, migrateStatus)
	lines := strings.Split(strings.TrimSpace(out.String()), "\n")
	if last := lines[len(lines)-1]; err != nil || len(lines) != 4 || !strings.Contains(last, "it is at migration 3, and this program knows them up to 2") {
		t.Errorf("migrate status = %v, printed\n%swant the two migrations and a line on the newer database", err, out.String())
	}
}

// nerve users and nerve workspaces do nothing on a database that a newer nerve
// has migrated: they would write this nerve's idea of tables that have changed.
func TestAdministratorCommandsRefuseANewerDatabase(t *testing.T) {
	t.Parallel()
	db := pgtest.NewDatabase(t)
	pool := openPool(t, db)
	if _, err := pool.Exec(pgtest.Soon(t), "INSERT INTO goose_db_version (version_id, is_applied) SELECT max(version_id) + 1, true FROM goose_db_version"); err != nil {
		t.Fatal(err)
	}
	cfg := testConfig(t, db, false)
	for name, run := range map[string]func(out io.Writer) error{
		"users create": func(out io.Writer) error {
			return Users(t.Context(), cfg, io.Discard, out, CreateUser("ann@example.com", "Tr0ub4dor&3"))
		},
		"workspaces create": func(out io.Writer) error {
			return Workspaces(t.Context(), cfg, io.Discard, out, CreateWorkspace("acme", "Acme", "ann@example.com"))
		},
	} {
		var out bytes.Buffer
		if err := run(&out); !errors.Is(err, postgres.ErrDatabaseNewer) || out.Len() != 0 {
			t.Errorf("nerve %s = %v, printed %q; want it refused, and nothing printed", name, err, out.String())
		}
	}
	var accounts int
	if err := pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM users").Scan(&accounts); err != nil || accounts != 0 {
		t.Errorf("%d accounts, %v; want none", accounts, err)
	}
}

func TestMigrateCommandsWithoutMigrations(t *testing.T) {
	t.Parallel()
	cfg := testConfig(t, pgtest.NewDatabase(t), false)
	tests := []struct {
		name string
		cmd  migrationCommand
		want string
	}{
		{"status", migrateStatus, "no migrations\n"},
		{"up", migrateUp, "no pending migrations\n"},
		{"down", migrateDown, "no applied migrations to roll back\n"},
		{"down in prod", refuseMigrateDown, "no applied migrations to roll back\n"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var out bytes.Buffer
			// An empty set of its own: the production set is not empty from M2 on.
			if err := runMigration(context.Background(), cfg, fstest.MapFS{}, &out, tt.cmd); err != nil {
				t.Fatalf("error = %v", err)
			}
			if out.String() != tt.want {
				t.Errorf("output = %q, want %q", out.String(), tt.want)
			}
		})
	}
}

func TestMigrateCommandReportsBadURL(t *testing.T) {
	t.Parallel()
	err := MigrateStatus(context.Background(), testConfig(t, "postgres://nerve:secret@localhost:notaport/nerve", false), &bytes.Buffer{})
	if err == nil || strings.Contains(err.Error(), "secret") {
		t.Errorf("MigrateStatus() = %v, want a database.url error without the password", err)
	}
}

// Once the logger exists, a fatal error of serve is also a structured log
// record (M0-P2 handoff 8).
func TestServeLogsAFatalError(t *testing.T) {
	t.Parallel()
	cfg := testConfig(t, unreachableDB, false)
	cfg.Log = config.LogConfig{Level: "error", Format: "json"}
	cfg.Auth.JWT.PrivateKeyFile = filepath.Join(t.TempDir(), "missing.pem")
	var logs bytes.Buffer

	err := Serve(context.Background(), cfg, &logs)

	want := `"level":"ERROR","msg":"nerve serve failed","error":"auth.jwt.private_key_file: no such file or directory"}`
	if err == nil || !strings.Contains(logs.String(), want) {
		t.Errorf("Serve() = %v, logs:\n%s\nwant a record ending %s", err, logs.String(), want)
	}
}
