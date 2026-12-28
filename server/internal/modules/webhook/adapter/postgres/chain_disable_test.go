package postgresadapter

// The two writes of a webhook and its pending rows that two of its chains can make at once, two connections, on the
// sessions of fence_fixture_test.go: a chain stopped for longer than its lease, whose webhook another now drains,
// records what its request came to while the other turns the webhook off.

import (
	"context"
	"fmt"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
)

// Neither ever holds a row the other waits for, so they do not deadlock, whichever comes first and whatever the
// webhook is turned off for: the record's log takes its webhook's row (the foreign key's check, FOR KEY SHARE) before
// the pending row it ends, and the disable takes it FOR UPDATE, not FOR NO KEY UPDATE as its change alone would, before
// the pending rows it ends. The second waits at its first statement, holding nothing; then both have written.
func TestADisableAndAnOldChainsRecordTakeTheWebhookFirst(t *testing.T) {
	for _, reason := range []domain.DisabledReason{domain.DisabledOwnerNotAdmin, domain.DisabledSecretUnavailable, domain.DisabledBacklog} {
		for _, first := range []string{"the record", "the disable"} {
			t.Run(string(reason)+"/"+first+" first", func(t *testing.T) {
				f := newFence(t)
				token := uuid.NewV7()
				h := f.hook(1, &token, fenceAt, 0)
				sent := f.pending(h, false)
				if err := f.store.InsertDeliveries(context.Background(), []app.PendingDelivery{sent}); err != nil {
					t.Fatal(err)
				}
				logged := func(ctx context.Context) error {
					return f.store.InsertLog(ctx, app.DeliveryLog{ID: uuid.NewV7(), WebhookID: h, OwnerID: f.owner, DeliveryID: sent.ID, EventID: sent.Event.ID,
						EventType: sent.Event.Type, Attempt: 1, RequestURL: "https://hooks.example/1", RequestHeaders: map[string]string{"X-Nerve-Event": sent.Event.Type}, ErrorKind: app.ErrorTimeout, CreatedAt: fenceAt})
				}
				settled := func(ctx context.Context) error {
					if err := f.store.Finish(ctx, sent.ID); err != nil {
						return err
					}
					return f.store.RecordFailure(ctx, h, fenceAt, time.Hour, true)
				}
				disabled := func(ctx context.Context) error {
					var written bool
					var err error
					switch reason {
					case domain.DisabledOwnerNotAdmin:
						written, err = f.store.DisableForOwner(ctx, h, f.owner)
					case domain.DisabledSecretUnavailable:
						written, err = f.store.DisableForSecret(ctx, h, [16]byte{0xab, 0xab, 0xab, 0xab, 0xab, 0xab, 0xab, 0xab, 0xab, 0xab, 0xab, 0xab, 0xab, 0xab, 0xab, 0xab})
					default:
						return f.store.DisableForBacklog(ctx, h)
					}
					if err == nil && !written {
						err = fmt.Errorf("the webhook was not turned off")
					}
					return err
				}
				ended := func(ctx context.Context) error {
					_, err := f.store.EndDeliveries(ctx, h, false, 100)
					return err
				}
				a, b := f.begin("A (the old chain's record)"), f.begin("B (the new chain's disable)")
				if first == "the record" {
					a.do(logged)
					out := f.waits(b, a, disabled)
					a.noWait(settled)
					a.end(nil)
					b.recv(out)
					b.noWait(ended)
					b.end(nil)
				} else {
					b.do(disabled)
					out := f.waits(a, b, logged)
					b.noWait(ended)
					b.end(nil)
					a.recv(out)
					a.noWait(settled)
					a.end(nil)
				}
				var got string
				if err := f.pool.QueryRow(context.Background(), `SELECT concat_ws(' ', is_active, disabled_reason, consecutive_failures,
						(SELECT count(*) FROM webhook_deliveries), (SELECT count(*) FROM webhook_logs)) FROM webhooks WHERE id = $1`, h).Scan(&got); err != nil {
					t.Fatal(err)
				}
				if want := "f " + string(reason) + " 1 0 1"; got != want {
					t.Errorf("on, reason, failures, pending rows, logs: %q; want %q", got, want)
				}
			})
		}
	}
}
