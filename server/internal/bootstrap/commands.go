package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"slices"
	"strings"
	"text/tabwriter"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/logging"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/webui"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// Serve implements `nerve serve`: it logs the effective configuration (secrets
// masked) to logOut, applies pending migrations when database.auto_migrate is
// on, and serves the API and the embedded web frontend until ctx is done.
// Once the logger exists, a fatal error is also logged, as a structured
// record (M0-P2 handoff 8).
func Serve(ctx context.Context, cfg config.Config, logOut io.Writer) (err error) {
	logger, err := logging.New(logOut, cfg.Log)
	if err != nil {
		return err
	}
	defer func() {
		if err != nil {
			logger.ErrorContext(ctx, "nerve serve failed", slog.Any("error", err))
		}
	}()
	logger.InfoContext(ctx, "configuration loaded", slog.Any("config", cfg))
	a, err := newApp(ctx, cfg, logger, migrations.FS(), webui.FS())
	if err != nil {
		return err
	}
	defer a.close()
	return a.run(ctx)
}

// MigrateUp implements `nerve migrate up`: it applies every pending migration
// and prints one "applied <file>" line each.
func MigrateUp(ctx context.Context, cfg config.Config, out io.Writer) error {
	return runMigration(ctx, cfg, migrations.FS(), out, migrateUp)
}

// MigrateDown implements `nerve migrate down`: it rolls back the latest
// migration and prints "rolled back <file>". In prod it only does so when
// destroyData says that losing the data with it is meant.
func MigrateDown(ctx context.Context, cfg config.Config, destroyData bool, out io.Writer) error {
	down := migrateDown
	if cfg.Env == config.EnvProd && !destroyData {
		down = refuseMigrateDown
	}
	return runMigration(ctx, cfg, migrations.FS(), out, down)
}

// MigrateStatus implements `nerve migrate status`: it prints a table of every
// migration and whether it has been applied, and after it that a newer nerve
// has migrated the database past them, if one has.
func MigrateStatus(ctx context.Context, cfg config.Config, out io.Writer) error {
	return runMigration(ctx, cfg, migrations.FS(), out, migrateStatus)
}

type migrationCommand func(context.Context, *postgres.Migrator, io.Writer) error

func runMigration(ctx context.Context, cfg config.Config, files fs.FS, out io.Writer, run migrationCommand) (err error) {
	pool, err := postgres.NewPool(ctx, cfg.Database)
	if err != nil {
		return err
	}
	defer pool.Close()
	m, err := postgres.NewMigrator(pool, files)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, m.Close()) }()
	return run(ctx, m, out)
}

func migrateUp(ctx context.Context, m *postgres.Migrator, out io.Writer) error {
	applied, err := m.Up(ctx)
	// Print what was applied even when a later migration failed.
	for _, mig := range applied {
		if writeErr := writeLine(out, "applied "+mig.Source); writeErr != nil {
			return errors.Join(err, writeErr)
		}
	}
	if err != nil {
		return err
	}
	if len(applied) == 0 {
		return writeLine(out, "no pending migrations")
	}
	return nil
}

func migrateDown(ctx context.Context, m *postgres.Migrator, out io.Writer) error {
	rolledBack, err := m.Down(ctx)
	if err != nil {
		return err
	}
	if rolledBack == nil {
		return writeLine(out, "no applied migrations to roll back")
	}
	return writeLine(out, "rolled back "+rolledBack.Source)
}

// refuseMigrateDown answers as migrateDown when there is nothing to roll back;
// else its error says what migrateDown would delete and what to do instead.
func refuseMigrateDown(ctx context.Context, m *postgres.Migrator, out io.Writer) error {
	if err := m.CheckNotNewer(ctx); err != nil {
		return fmt.Errorf("migrate down: %w", err)
	}
	statuses, err := m.Status(ctx)
	if err != nil {
		return err
	}
	for _, s := range slices.Backward(statuses) {
		if s.Applied {
			return fmt.Errorf("migrate down: rolling back %s deletes the tables and columns it added, with all the data in them. "+
				"To undo an upgrade that went wrong, restore the backup taken before it. To roll back and lose the data, add --destroy-data", s.Source)
		}
	}
	return writeLine(out, "no applied migrations to roll back")
}

func migrateStatus(ctx context.Context, m *postgres.Migrator, out io.Writer) error {
	statuses, err := m.Status(ctx)
	if err != nil {
		return err
	}
	if len(statuses) == 0 {
		return writeLine(out, "no migrations")
	}
	tw := tabwriter.NewWriter(out, 0, 0, 2, ' ', 0)
	// tabwriter buffers; write errors are reported by Flush.
	_, _ = fmt.Fprintln(tw, "VERSION\tSTATE\tAPPLIED AT\tSOURCE")
	for _, s := range statuses {
		state, appliedAt := "pending", "-"
		if s.Applied {
			state, appliedAt = "applied", s.AppliedAt.UTC().Format(time.RFC3339)
		}
		_, _ = fmt.Fprintf(tw, "%d\t%s\t%s\t%s\n", s.Version, state, appliedAt, s.Source)
	}
	if err := tw.Flush(); err != nil {
		return err
	}
	err = m.CheckNotNewer(ctx)
	if errors.Is(err, postgres.ErrDatabaseNewer) {
		return writeLine(out, err.Error())
	}
	return err
}

// openForCommand is the pool of an administrator's command, nerve users or
// nerve workspaces, on the database of cfg. It refuses one that a newer nerve
// has migrated, as nerve serve does: the command would write this nerve's idea
// of tables that have changed since. On a database never migrated the look at
// its version leaves goose's own table there, empty but for its first row, as
// migrate up would.
func openForCommand(ctx context.Context, cfg config.DatabaseConfig) (*pgxpool.Pool, error) {
	pool, err := postgres.NewPool(ctx, cfg)
	if err != nil {
		return nil, err
	}
	m, err := postgres.NewMigrator(pool, migrations.FS())
	if err == nil {
		err = errors.Join(m.CheckNotNewer(ctx), m.Close())
	}
	if err != nil {
		pool.Close()
		return nil, err
	}
	return pool, nil
}

func writeLine(w io.Writer, line string) error {
	_, err := io.WriteString(w, line+"\n")
	return err
}

// cliFieldName names a use case's field as the administrator's commands
// know it; a field it does not know keeps its own name.
func cliFieldName(field string) string {
	switch field {
	case "email":
		return "--email"
	case "new_email":
		return "--new-email"
	case "password":
		return "the password"
	case "slug":
		return "--slug"
	case "name":
		return "--name"
	default:
		return field
	}
}

// commandError is err as one line for the administrator: the invalid
// fields of a domain error, each as "<field> <problem>", or its detail.
func commandError(err error) error {
	var se *shared.Error
	if !errors.As(err, &se) || len(se.Fields) == 0 {
		return err
	}
	problems := make([]string, len(se.Fields))
	for i, f := range se.Fields {
		problems[i] = cliFieldName(f.Field) + " " + f.Message
	}
	return errors.New(strings.Join(problems, "; "))
}
