package bootstrap

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// transactions are the kinds of transaction nerve serve does its work in. A
// kind settles how long its transactions wait for a lock that another one
// holds, and what becomes of one that has waited too long; app_modules.go
// gives each module the kinds of its work. A transaction begun inside
// another joins it (postgres.TxManager), so the kind that counts is the
// outermost's: an event's subscribers wait as the write that publishes it.
type transactions struct {
	// requests are what a request of the API writes: each of their waits
	// for a lock ends at database.lock_timeout, and all of them at the
	// request's deadline, whichever comes first, and the request is answered
	// 503 server_busy (answeredTx).
	requests shared.TxManager
	// jobs are the background jobs' that want the rows requests do: their
	// waits end as the requests', but with the transaction's own error, which
	// fails the job's attempt.
	jobs shared.TxManager
	// patient are the webhooks' deliveries', and the files' cleanup's and
	// purge's. Their waits end only with the job, at its own timeout or
	// budget: no request waits behind them for an answer, and a wait given
	// up would only be begun again, by the job's retry or its next run.
	patient shared.TxManager
	// snapshots are what a request, or a delivery, reads: each its own
	// read-only snapshot, all of its statements in it. They take no row lock
	// and so wait for no write.
	snapshots shared.TxManager
}

// newTransactions are the kinds on pool, their timeouts c's.
func newTransactions(pool *pgxpool.Pool, c config.DatabaseConfig) transactions {
	bounded := postgres.NewTxManager(pool, c.CommitTimeout, postgres.LockTimeout(c.LockTimeout))
	return transactions{
		requests:  answeredTx{tx: bounded},
		jobs:      bounded,
		patient:   postgres.NewTxManager(pool, c.CommitTimeout),
		snapshots: postgres.NewTxManager(pool, c.CommitTimeout, postgres.ReadOnlySnapshot()),
	}
}

// newCommandTx are the transactions of an administrator's command, nerve
// users and nerve workspaces, a kind of its own: a command waits for a lock
// until its operator interrupts it (M3 design 17.4).
func newCommandTx(pool *pgxpool.Pool, c config.DatabaseConfig) shared.TxManager {
	return postgres.NewTxManager(pool, c.CommitTimeout)
}

// answeredTx gives a transaction of tx that failed for the database's sake
// the answer of its request. One that a wait for a lock ended
// (postgres.LockNotAvailable) is server_busy: too much is written there now,
// and the client tries again after Retry-After. One whose COMMIT got no
// answer is outcome_unknown: the client reads again before it does anything
// else. The database's error goes with the answer, for the log
// (httpserver.APIErrors.Write). One begun inside another leaves the answer to
// the outermost, whose kind counts.
type answeredTx struct {
	tx shared.TxManager
}

// poolAnswered gives a request's error the answer server_busy when its time
// was up before it had a connection of the pool (postgres.ErrPoolInUse): too
// much is going on now. Any request can come to that, in a transaction or
// not, and first where its credential is read: so it is told where every
// error is answered (httpserver.APIConfig.Answer).
func poolAnswered(err error) error {
	if errors.Is(err, postgres.ErrPoolInUse) {
		return fmt.Errorf("%w (%w)", shared.ServerBusy(busyRetry), err)
	}
	return err
}

func (a answeredTx) WithinTx(ctx context.Context, fn func(ctx context.Context) error) error {
	_, inside := postgres.Tx(ctx)
	err := a.tx.WithinTx(ctx, fn)
	switch {
	case inside:
		return err
	case errors.Is(err, postgres.ErrOutcomeUnknown):
		return fmt.Errorf("%w (%w)", shared.OutcomeUnknown(), err)
	case postgres.LockNotAvailable(err):
		return fmt.Errorf("%w (%w)", shared.ServerBusy(busyRetry), err)
	}
	return err
}
