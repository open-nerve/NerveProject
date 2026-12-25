package httpadapter

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/gate"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// readSlotWait is how long a read waits for a slot before it is refused, for
// its client's share and for one of all together. An image is read in
// milliseconds, so the images of a page, which all come at once, get their turn
// long before that; a read that does not is behind slow downloads, and is
// better refused than left hanging. The server's global read and write timeouts
// go on while it waits: this is far below the shipped ones.
const readSlotWait = 5 * time.Second

// slots bound how many transfers of a kind run at once: those of each client,
// and all together.
type slots struct {
	kind  string // "upload" or "read", for the log
	share *gate.Keyed[string]
	all   *gate.Keyed[struct{}]
}

// newSlots are total slots, of which one client has at most half, or the only
// one; limits are how many may wait for either, and how long. With a few bytes a
// client can keep a transfer going for minutes: with all the slots, one that is
// broken, or tries that out, would shut everyone else out.
//
// This does not stop someone with many addresses, each of which counts as a
// client, and an IPv6 network has thousands: against that, the proxy in front
// has to bound the connections. A smaller share would not stop it either, but
// would hurt an office, which is often one client behind one address.
func newSlots(kind string, total int, limits gate.Limits) slots {
	limits.PerKey = max(total/2, 1)
	share := gate.New[string](limits)
	limits.PerKey = total
	return slots{kind, share, gate.New[struct{}](limits)}
}

// claim takes one of s for r and returns its release. When it gets none it
// answers r itself: 503 server_busy, whose cause goes with it for the log
// (httpserver.APIErrors.Write), or 499 when r's client went away while it
// waited. A client is whom the rate limits count as one.
func (t *Transfer) claim(w http.ResponseWriter, r *http.Request, s slots) (func(), bool) {
	ctx, cancel := context.WithTimeoutCause(r.Context(), readSlotWait, gate.ErrTimeout)
	defer cancel()
	release, whose, err := s.enter(ctx, httpserver.RequestMetaFrom(ctx).IPKey)
	if err == nil {
		return release, true
	}
	if errors.Is(err, context.DeadlineExceeded) {
		err = context.Cause(ctx) // ErrTimeout: the waits for both took that long together.
	}
	if errors.Is(err, gate.ErrFull) || errors.Is(err, gate.ErrTimeout) {
		err = fmt.Errorf("%w (%s %s slots: %w)", shared.ServerBusy(time.Second), whose, s.kind, err)
	}
	t.failed(w, r, err)
	return nil, false
}

// enter takes one of the client's share, and then one of all: while it waits for
// the first, it keeps no one else from the second. When it gets none, it says
// of whose.
func (s slots) enter(ctx context.Context, client string) (release func(), whose string, err error) {
	leaveShare, err := s.share.Enter(ctx, client)
	if err != nil {
		return nil, "this client's", err
	}
	leaveAll, err := s.all.Enter(ctx, struct{}{})
	if err != nil {
		leaveShare()
		return nil, "the", err
	}
	return func() { leaveAll(); leaveShare() }, "", nil
}
