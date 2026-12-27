package postgres_test

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

// atCommit has notes run statement, of PL/pgSQL, at the COMMIT of each
// transaction that inserted one: a deferred constraint trigger.
func atCommit(t *testing.T, pool *pgxpool.Pool, statement string) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), `CREATE FUNCTION at_commit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN `+statement+` RETURN NULL; END $$;
		CREATE CONSTRAINT TRIGGER at_commit AFTER INSERT ON notes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION at_commit()`); err != nil {
		t.Fatal(err)
	}
}

// losesTheAnswer is a connection to PostgreSQL that breaks once a COMMIT
// sent on it is answered, before the answer is read.
type losesTheAnswer struct {
	net.Conn
	committing atomic.Bool
}

func (c *losesTheAnswer) Write(b []byte) (int, error) {
	if bytes.Contains(b, []byte("commit\x00")) {
		c.committing.Store(true)
	}
	return c.Conn.Write(b)
}

func (c *losesTheAnswer) Read(b []byte) (int, error) {
	n, err := c.Conn.Read(b)
	if c.committing.Load() {
		return 0, io.ErrUnexpectedEOF
	}
	return n, err
}

// A COMMIT whose answer never came may have committed: here it did, the
// connection having broken after it. WithinTx says that it does not know.
func TestACommitWhoseAnswerIsLostHasAnUnknownOutcome(t *testing.T) {
	pool := newNotes(t, 1)
	config := pool.Config()
	config.ConnConfig.DialFunc = func(ctx context.Context, network, addr string) (net.Conn, error) {
		conn, err := new(net.Dialer).DialContext(ctx, network, addr)
		return &losesTheAnswer{Conn: conn}, err
	}
	breaking, err := pgxpool.NewWithConfig(context.Background(), config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(breaking.Close)

	err = postgres.NewTxManager(breaking, commitTimeout).WithinTx(context.Background(), func(ctx context.Context) error {
		return insertNote(ctx, breaking, 1)
	})

	if !errors.Is(err, postgres.ErrOutcomeUnknown) {
		t.Errorf("WithinTx() = %v, want ErrOutcomeUnknown", err)
	}
	if n := countNotes(t, pool); n != 1 {
		t.Errorf("notes = %d, want the one committed", n)
	}
}

// Only a COMMIT that was sent and got no answer has an unknown outcome: one
// too long in coming, or a connection that the server ends instead of
// answering. An error PostgreSQL answers with, a transaction it had given up
// already, and a COMMIT that was never sent are failures: nothing was
// committed.
func TestOnlyACommitWithoutAnAnswerHasAnUnknownOutcome(t *testing.T) {
	for _, tt := range []struct {
		name    string
		at      string // the statement of the COMMIT
		then    func(ctx context.Context, pool *pgxpool.Pool) error
		unknown bool
		cause   func(err error) bool
	}{
		{"no answer in time", "PERFORM pg_sleep(30);", nil, true, func(err error) bool { return errors.Is(err, context.DeadlineExceeded) }},
		{"the server ends the connection", "PERFORM pg_terminate_backend(pg_backend_pid());", nil, true, sqlState("57P01")},
		{"a constraint refuses it", "RAISE EXCEPTION 'refused' USING ERRCODE = 'check_violation';", nil, false, sqlState("23514")},
		{"a statement had failed", "NULL;", func(ctx context.Context, pool *pgxpool.Pool) error {
			_, _ = postgres.DB(ctx, pool).Exec(ctx, "SELECT 1/0")
			return nil
		}, false, func(err error) bool { return errors.Is(err, pgx.ErrTxCommitRollback) }},
		{"the connection was closed before it", "NULL;", func(ctx context.Context, _ *pgxpool.Pool) error {
			tx, _ := postgres.Tx(ctx)
			return tx.Conn().Close(ctx)
		}, false, func(err error) bool { return errors.Is(err, pgconn.ErrConnClosed) }},
		{"rows left open keep the connection busy", "NULL;", func(ctx context.Context, pool *pgxpool.Pool) error {
			_, err := postgres.DB(ctx, pool).Query(ctx, "SELECT generate_series(1, 100000)")
			return err
		}, false, func(err error) bool { return strings.Contains(err.Error(), "conn busy") }},
	} {
		t.Run(tt.name, func(t *testing.T) {
			pool := newNotes(t, 1)
			atCommit(t, pool, tt.at)

			err := postgres.NewTxManager(pool, 300*time.Millisecond).WithinTx(context.Background(), func(ctx context.Context) error {
				if err := insertNote(ctx, pool, 1); err != nil || tt.then == nil {
					return err
				}
				return tt.then(ctx, pool)
			})

			if err == nil || errors.Is(err, postgres.ErrOutcomeUnknown) != tt.unknown || !tt.cause(err) {
				t.Errorf("WithinTx() = %v; want it to fail for its cause, its outcome unknown: %t", err, tt.unknown)
			}
			if n := countNotes(t, pool); n != 0 {
				t.Errorf("notes = %d, want 0", n)
			}
		})
	}
}

// sqlState reports whether an error is PostgreSQL's of code.
func sqlState(code string) func(err error) bool {
	return func(err error) bool {
		var pgErr *pgconn.PgError
		return errors.As(err, &pgErr) && pgErr.Code == code
	}
}
