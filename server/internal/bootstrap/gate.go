package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	platformgate "github.com/open-nerve/NerveProject/server/internal/platform/gate"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The projects' write gate (M4 design 3.5, 11.11), which answers its
// refusals as 503 server_busy: a project too busy for one more write now,
// which the client tries again after Retry-After. The gate's own error goes
// with the answer, for the log (httpserver.APIErrors.Write).

// busyRetry is the Retry-After of a request refused as server_busy, by the
// gate or for a lock it waited too long for (answeredTx).
const busyRetry = time.Second

// writeGate is platform/gate's gate per project as issue's WriteGate.
type writeGate struct {
	gate *platformgate.Keyed[uuid.UUID]
}

// newWriteGate is the write gate of issue.write_gate.
func newWriteGate(c config.WriteGateConfig) writeGate {
	limits := platformgate.Limits{PerKey: c.PerProject, MaxQueue: c.MaxQueue, MaxWait: c.MaxWait}
	return writeGate{gate: platformgate.New[uuid.UUID](limits)}
}

// Enter enters the projects' gates, one after another, in their order: a
// write the gate refuses, a queue full or its wait at max_wait, or whose
// request's deadline has passed when it comes to the first gate or while
// it waits at one, is server_busy; one whose request is cancelled keeps
// context.Canceled, which no one waits for the answer of. A later gate
// with a free place it enters at once, without looking at its request.
func (g writeGate) Enter(ctx context.Context, projectIDs ...uuid.UUID) (func(), error) {
	leave, err := g.gate.Enter(ctx, projectIDs...)
	if errors.Is(err, platformgate.ErrFull) || errors.Is(err, platformgate.ErrTimeout) || errors.Is(err, context.DeadlineExceeded) {
		return nil, fmt.Errorf("%w (the project's write gate: %w)", shared.ServerBusy(busyRetry), err)
	}
	return leave, err
}

// outermostGate is the write gate for a write that must begin its own
// transaction, as an asset's and a project image's do: inside another's it
// would wait at the gate with a connection and locks in hand.
type outermostGate struct{ gate writeGate }

func (g outermostGate) Enter(ctx context.Context, projectIDs ...uuid.UUID) (func(), error) {
	if _, nested := postgres.Tx(ctx); nested {
		return nil, errors.New("a write of an asset or an image cannot join an existing transaction")
	}
	return g.gate.Enter(ctx, projectIDs...)
}
