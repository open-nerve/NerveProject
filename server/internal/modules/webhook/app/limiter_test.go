package app_test

import (
	"sync"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
)

// take takes the places of webhook and of workspace on l, failing the test unless they were free.
func take(t *testing.T, l *app.Limiter, webhook, workspace uuid.UUID) func() {
	t.Helper()
	release, ok := l.Take(webhook, workspace)
	if !ok {
		t.Fatalf("Take(%s, %s) refused; want the places", webhook, workspace)
	}
	return release
}

// refused fails the test unless l refuses the places of webhook and of workspace.
func refused(t *testing.T, l *app.Limiter, webhook, workspace uuid.UUID) {
	t.Helper()
	if release, ok := l.Take(webhook, workspace); ok {
		release()
		t.Fatalf("Take(%s, %s) took the places; want them refused", webhook, workspace)
	}
}

// A webhook has one delivery in flight at most (M8 design 3.3, M8 P2c spec R12): a second delivery to it is refused
// while the first holds its place, whatever its workspace has left, and takes it once the first gives it back; another
// webhook of the workspace takes its own.
func TestALimiterHoldsOneDeliveryOfAWebhook(t *testing.T) {
	l := app.NewLimiter(4)
	webhook, other, workspace := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	release := take(t, l, webhook, workspace)
	refused(t, l, webhook, workspace)
	refused(t, l, webhook, uuid.NewV7())
	take(t, l, other, workspace)
	release()
	take(t, l, webhook, workspace)
}

// A workspace has at most the limiter's number of deliveries in flight (M8 P2c spec R12, re-106 I2 (a)): one more is
// refused, of a webhook whose own place is free, while another workspace's goes on; the places are taken both or
// neither, so the refused webhook's own place is free for another workspace; one given back lets the next in.
func TestALimiterHoldsAWorkspacesDeliveriesToItsNumber(t *testing.T) {
	l := app.NewLimiter(2)
	acme, globex := uuid.NewV7(), uuid.NewV7()
	first := take(t, l, uuid.NewV7(), acme)
	take(t, l, uuid.NewV7(), acme)
	third := uuid.NewV7()
	refused(t, l, third, acme)
	take(t, l, uuid.NewV7(), globex)
	take(t, l, third, globex)()
	first()
	take(t, l, third, acme)
	refused(t, l, uuid.NewV7(), acme)
}

// release gives both places back once, however often it is called: a second call frees no place another delivery
// holds.
func TestALimitersReleaseGivesThePlacesBackOnce(t *testing.T) {
	l := app.NewLimiter(1)
	webhook, workspace := uuid.NewV7(), uuid.NewV7()
	release := take(t, l, webhook, workspace)
	release()
	release()
	take(t, l, uuid.NewV7(), workspace)
	refused(t, l, uuid.NewV7(), workspace)
	refused(t, l, webhook, workspace)
}

// Deliveries racing for one webhook's place get it once (run with -race): the limiter holds its count under its lock.
func TestALimiterGivesARacedPlaceOnce(t *testing.T) {
	l := app.NewLimiter(8)
	webhook, workspace := uuid.NewV7(), uuid.NewV7()
	var wg sync.WaitGroup
	var mu sync.Mutex
	took := 0
	for range 32 {
		wg.Go(func() {
			if _, ok := l.Take(webhook, workspace); ok {
				mu.Lock()
				took++
				mu.Unlock()
			}
		})
	}
	wg.Wait()
	if took != 1 {
		t.Fatalf("%d of 32 racing deliveries took the webhook's place; want 1", took)
	}
}
