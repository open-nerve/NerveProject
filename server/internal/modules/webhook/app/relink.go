package app

import (
	"context"
	"fmt"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

const (
	// relinkBatch is how many chains a relink reclaims, and opens, at most, and how many pending rows each of its drops
	// deletes at most (M8 P2d spec §2.6): more wait for the next run.
	relinkBatch = 1000
	// dropBudget is how long, on the runtime clock, a relink drops the pending rows with deliveries off (R11).
	dropBudget = 10 * time.Second
)

// RelinkDeps are what the relink needs (M8 P2d spec §2.6): the chains' store, the drains' enqueueing, the transaction
// both run in, the runtime clock (R13), the lease, how long a chain's job may go without its beat before the chain is
// given a new token and job (R12), and whether deliveries are on (webhook.delivery_enabled, R11).
type RelinkDeps struct {
	Chains     RelinkChains
	Drains     Drains
	Tx         shared.TxManager
	RuntimeNow func() time.Time
	Lease      time.Duration
	Enabled    bool
}

// Relink is a run of webhook.relink (M8 design 3.3, M8 P2d spec §2.6, R11, R12): it gives the chains whose job is lost
// a new token and job, and opens those whose wake_at has come; with deliveries off, it drops the pending rows. It reads
// no resource, sends nothing and writes no log.
type Relink struct {
	d RelinkDeps
}

// NewRelink builds the relink of d.
func NewRelink(d RelinkDeps) *Relink {
	return &Relink{d: d}
}

// Execute, in one transaction on the runtime clock's now, reclaims at most relinkBatch of the chains whose beat is
// older than the lease and, with deliveries on, opens at most relinkBatch of the chains whose wake_at has come, then
// enqueues a drain for each chain the two answered and for no other: a chain and its job commit together or not at
// all. With deliveries off it opens none, and then, on the pool, drops the pending rows a batch at a time until one
// comes short or dropBudget is used up; the next run drops on. Its error ends the run; the next one starts over.
func (r *Relink) Execute(ctx context.Context) error {
	now := r.d.RuntimeNow()
	if err := r.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		chains, err := r.d.Chains.ReclaimChains(ctx, now, now.Add(-r.d.Lease), relinkBatch)
		if err != nil {
			return err
		}
		if r.d.Enabled {
			woken, err := r.d.Chains.WakeChains(ctx, now, relinkBatch)
			if err != nil {
				return err
			}
			chains = append(chains, woken...)
		}
		if len(chains) == 0 {
			return nil
		}
		return r.d.Drains.Enqueue(ctx, chains)
	}); err != nil {
		return fmt.Errorf("relink the chains: %w", err)
	}
	if r.d.Enabled {
		return nil
	}
	return r.drop(ctx)
}

// drop deletes the pending rows, each batch in its own statement on the pool, until a batch comes short of
// relinkBatch or dropBudget is used up.
func (r *Relink) drop(ctx context.Context) error {
	until := r.d.RuntimeNow().Add(dropBudget)
	for r.d.RuntimeNow().Before(until) {
		n, err := r.d.Chains.DropDeliveries(ctx, relinkBatch)
		if err != nil {
			return fmt.Errorf("drop the pending deliveries: %w", err)
		}
		if n < relinkBatch {
			return nil
		}
	}
	return nil
}
