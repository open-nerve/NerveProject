package app_test

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// relinkStart is the runtime clock's moment a relink starts at; its lease is three minutes, not the module's two, so
// that the cutoff is the given lease's.
var relinkStart = time.Date(2026, 12, 7, 9, 0, 0, 0, time.UTC)

const relinkLease = 3 * time.Minute

// relinkWorld is the relink's ports: its chains, the drains and the runtime clock. It logs each call, as
// sharedtest.Note does, the moments as offsets from relinkStart. Each drop answers the next of dropped, the last again,
// and moves the clock tick.
type relinkWorld struct {
	now               time.Time
	calls             []string
	reclaimed, woken  []app.Chain
	dropped           []int
	tick              time.Duration
	reclaimErr        error
	wakeErr, dropErr  error
	enqueueErr, txErr error
}

func (w *relinkWorld) note(ctx context.Context, format string, a ...any) {
	sharedtest.Note(ctx, &w.calls, format, a...)
}

func relinkSince(t time.Time) string { return t.Sub(relinkStart).String() }

func (w *relinkWorld) ReclaimChains(ctx context.Context, now, cutoff time.Time, batch int) ([]app.Chain, error) {
	w.note(ctx, "ReclaimChains now=%s cutoff=%s batch=%d", relinkSince(now), relinkSince(cutoff), batch)
	return w.reclaimed, w.reclaimErr
}

func (w *relinkWorld) WakeChains(ctx context.Context, now time.Time, batch int) ([]app.Chain, error) {
	w.note(ctx, "WakeChains now=%s batch=%d", relinkSince(now), batch)
	return w.woken, w.wakeErr
}

func (w *relinkWorld) DropDeliveries(ctx context.Context, batch int) (int, error) {
	w.note(ctx, "DropDeliveries batch=%d", batch)
	n := w.dropped[0]
	if len(w.dropped) > 1 {
		w.dropped = w.dropped[1:]
	}
	w.now = w.now.Add(w.tick)
	return n, w.dropErr
}

func (w *relinkWorld) Enqueue(ctx context.Context, chains []app.Chain) error {
	w.note(ctx, "Enqueue [%s]", relinkNames(chains))
	return w.enqueueErr
}

func (w *relinkWorld) relink(enabled bool) *app.Relink {
	return app.NewRelink(app.RelinkDeps{Chains: w, Drains: w, Tx: &sharedtest.Tx{Log: &w.calls, CommitErr: w.txErr},
		RuntimeNow: func() time.Time { return w.now }, Lease: relinkLease, Enabled: enabled})
}

func newRelinkWorld() *relinkWorld {
	return &relinkWorld{now: relinkStart, dropped: []int{0}}
}

func relinkChain() app.Chain {
	return app.Chain{WebhookID: uuid.NewV7(), WorkspaceID: uuid.NewV7(), ChainID: uuid.NewV7()}
}

// relinkNames names chains by their webhooks' and tokens' first eight hex digits, in their order.
func relinkNames(chains []app.Chain) string {
	names := make([]string, len(chains))
	for n, c := range chains {
		names[n] = c.WebhookID.String()[:8] + "/" + c.ChainID.String()[:8]
	}
	return strings.Join(names, " ")
}

// relinkEnqueued is the log of the drains of chains enqueued in the transaction.
func relinkEnqueued(chains ...app.Chain) string { return "Enqueue [" + relinkNames(chains) + "]" }

// With deliveries on, one run of the relink (M8 P2d spec §2.6, R11, R12), in one transaction, first reclaims at most
// 1000 of the chains whose beat is older than the lease, now on the runtime clock less RelinkDeps.Lease, then opens at
// most 1000 of the chains whose wake_at has come, and enqueues in that transaction one drain for each chain the two
// answered, the reclaimed first, and for no other. It drops no pending row.
func TestARelinkReclaimsThenWakesAndEnqueuesWhatTheyAnswered(t *testing.T) {
	w := newRelinkWorld()
	w.reclaimed, w.woken = []app.Chain{relinkChain()}, []app.Chain{relinkChain(), relinkChain()}
	if err := w.relink(true).Execute(t.Context()); err != nil {
		t.Fatal(err)
	}
	want := []string{"Begin", "ReclaimChains now=0s cutoff=-3m0s batch=1000", "WakeChains now=0s batch=1000",
		relinkEnqueued(w.reclaimed[0], w.woken[0], w.woken[1])}
	if !slices.Equal(w.calls, want) {
		t.Fatalf("calls\n%q\nwant\n%q", w.calls, want)
	}
}

// With deliveries off (webhook.delivery_enabled false, R11) a run still reclaims the chains whose lease ran out and
// enqueues their drains in its transaction, which end their webhooks' rows, but opens no chain whose wake_at has come:
// after the transaction, on the pool, it drops the pending rows 1000 at a time until a batch comes short.
func TestARelinkWithDeliveriesOffReclaimsAndDropsTheRowsButWakesNone(t *testing.T) {
	w := newRelinkWorld()
	w.reclaimed, w.woken, w.dropped = []app.Chain{relinkChain()}, []app.Chain{relinkChain()}, []int{1000, 1000, 17}
	if err := w.relink(false).Execute(t.Context()); err != nil {
		t.Fatal(err)
	}
	want := []string{"Begin", "ReclaimChains now=0s cutoff=-3m0s batch=1000", relinkEnqueued(w.reclaimed[0]),
		"DropDeliveries batch=1000 outside tx", "DropDeliveries batch=1000 outside tx", "DropDeliveries batch=1000 outside tx"}
	if !slices.Equal(w.calls, want) {
		t.Fatalf("calls\n%q\nwant\n%q", w.calls, want)
	}
}

// The drop stops when its 10 seconds on the runtime clock are used up, whatever is left (R11): batches of 1000 that
// each take 3 seconds stop after the fourth, the next run dropping on.
func TestARelinksDropStopsAtItsBudget(t *testing.T) {
	w := newRelinkWorld()
	w.dropped, w.tick = []int{1000}, 3*time.Second
	if err := w.relink(false).Execute(t.Context()); err != nil {
		t.Fatal(err)
	}
	drops := 0
	for _, c := range w.calls {
		if c == "DropDeliveries batch=1000 outside tx" {
			drops++
		}
	}
	if drops != 4 {
		t.Fatalf("%d drops in %q; want 4, the budget then used up", drops, w.calls)
	}
}

// A run with no chain to reclaim and none to wake enqueues nothing; with deliveries on it drops nothing either.
func TestARelinkWithNothingDueDoesNothing(t *testing.T) {
	w := newRelinkWorld()
	if err := w.relink(true).Execute(t.Context()); err != nil {
		t.Fatal(err)
	}
	want := []string{"Begin", "ReclaimChains now=0s cutoff=-3m0s batch=1000", "WakeChains now=0s batch=1000"}
	if !slices.Equal(w.calls, want) {
		t.Fatalf("calls\n%q\nwant\n%q", w.calls, want)
	}
}

// Each step's error is the run's, which fails with it: a failed reclaim wakes and enqueues nothing, a failed wake
// enqueues nothing, a failed enqueue or commit fails the transaction (its chains roll back with it), and with
// deliveries off neither drops a row; a failed drop stops the drop.
func TestARelinksErrorsAreItsOwn(t *testing.T) {
	boom, expired := errors.New("boom"), relinkChain()
	for _, tt := range []struct {
		name    string
		enabled bool
		set     func(*relinkWorld)
		want    []string
	}{
		{"reclaim", true, func(w *relinkWorld) { w.reclaimErr = boom }, []string{"Begin", "ReclaimChains now=0s cutoff=-3m0s batch=1000"}},
		{"reclaim off", false, func(w *relinkWorld) { w.reclaimErr = boom }, []string{"Begin", "ReclaimChains now=0s cutoff=-3m0s batch=1000"}},
		{"wake", true, func(w *relinkWorld) { w.wakeErr = boom },
			[]string{"Begin", "ReclaimChains now=0s cutoff=-3m0s batch=1000", "WakeChains now=0s batch=1000"}},
		{"enqueue off", false, func(w *relinkWorld) { w.reclaimed, w.enqueueErr = []app.Chain{expired}, boom },
			[]string{"Begin", "ReclaimChains now=0s cutoff=-3m0s batch=1000", relinkEnqueued(expired)}},
		{"commit off", false, func(w *relinkWorld) { w.txErr = boom }, []string{"Begin", "ReclaimChains now=0s cutoff=-3m0s batch=1000"}},
		{"drop", false, func(w *relinkWorld) { w.dropped, w.dropErr = []int{1000}, boom },
			[]string{"Begin", "ReclaimChains now=0s cutoff=-3m0s batch=1000", "DropDeliveries batch=1000 outside tx"}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newRelinkWorld()
			tt.set(w)
			if err := w.relink(tt.enabled).Execute(t.Context()); !errors.Is(err, boom) {
				t.Fatalf("Execute = %v; want the %s's error", err, tt.name)
			}
			if !slices.Equal(w.calls, tt.want) {
				t.Fatalf("calls\n%q\nwant\n%q", w.calls, tt.want)
			}
		})
	}
}
