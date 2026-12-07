package postgresadapter_test

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// hook is the webhook numbered n of workspace, to a URL of its own, on and
// taking issues, owned, created and last changed by owner at at, its secret
// sealed under keyID: what a creation stores (M8 P2b spec §2.8).
func hook(n int, workspace, owner uuid.UUID, at time.Time) domain.Webhook {
	return domain.Webhook{ID: numberedID(n), WorkspaceID: workspace, URL: fmt.Sprintf("https://hooks.example/%d", n), OwnerID: owner,
		Issue: true, Active: true, SecretKeyID: [16]byte(keyID), CreatedAt: at, UpdatedAt: at, CreatedByID: &owner, UpdatedByID: &owner}
}

// insertHooks stores each of ws through the store, its secret sealed as
// sealed.
func insertHooks(t *testing.T, s *postgresadapter.Store, ws ...domain.Webhook) {
	t.Helper()
	for _, w := range ws {
		if err := s.InsertWebhook(context.Background(), w, sealed); err != nil {
			t.Fatal(err)
		}
	}
}

// secretOf is the webhook id's sealed secret and key id, as its row holds
// them.
func secretOf(t *testing.T, pool *pgxpool.Pool, id uuid.UUID) (ciphertext, key []byte) {
	t.Helper()
	if err := pool.QueryRow(context.Background(), "SELECT secret_ciphertext, secret_key_id FROM webhooks WHERE id = $1", id).
		Scan(&ciphertext, &key); err != nil {
		t.Fatal(err)
	}
	return ciphertext, key
}

func found(t *testing.T, s *postgresadapter.Store, id uuid.UUID) domain.Webhook {
	t.Helper()
	w, ok, err := s.FindWebhook(context.Background(), id)
	if err != nil || !ok {
		t.Fatalf("read webhook %s: found %v, %v", id, ok, err)
	}
	return w
}

func hookIDs(ws []domain.Webhook) []uuid.UUID {
	out := make([]uuid.UUID, len(ws))
	for i, w := range ws {
		out[i] = w.ID
	}
	return out
}

// A webhook is stored and read back as written, every column (M8 P2b spec
// §2.9): its URL, owner, five kinds, whether it is on, why not and its
// failures and the moment of the first (M8 P2d spec §2.3), its key id, its
// creation and last change by their writers; its
// secret stored sealed as given, which no read answers, and no deletion.
// A plain creation's and one with every column set apart from the default
// read back alike.
func TestAWebhookRoundTrips(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	plain := hook(1, w.workspace, w.owner, now.Add(-time.Hour))
	every := domain.Webhook{ID: numberedID(2), WorkspaceID: w.workspace, URL: "http://10.0.0.7:8080/in/hooks?x=%2F&y=1", OwnerID: w.deleter,
		Project: true, Cycle: true, IssueComment: true, DisabledReason: domain.DisabledFailures, ConsecutiveFailures: 7, FailingSince: new(now.Add(-time.Minute)),
		SecretKeyID: [16]byte{1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16}, CreatedAt: now.Add(-2 * time.Hour), UpdatedAt: now.Add(-time.Minute),
		CreatedByID: &w.owner, UpdatedByID: &w.deleter}
	everySealed := bytes.Repeat([]byte{0x5a}, 29)
	insertHooks(t, s, plain)
	if err := s.InsertWebhook(ctx, every, everySealed); err != nil {
		t.Fatal(err)
	}
	for _, want := range []struct {
		hook   domain.Webhook
		sealed []byte
	}{{plain, sealed}, {every, everySealed}} {
		if got := found(t, s, want.hook.ID); !reflect.DeepEqual(got, want.hook) {
			t.Errorf("read %+v\nwant %+v", got, want.hook)
		}
		ciphertext, key := secretOf(t, pool, want.hook.ID)
		if !bytes.Equal(ciphertext, want.sealed) || !bytes.Equal(key, want.hook.SecretKeyID[:]) {
			t.Errorf("webhook %s stored its secret %x under %x; want %x under %x", want.hook.ID, ciphertext, key, want.sealed, want.hook.SecretKeyID)
		}
		var deleted bool
		if err := pool.QueryRow(ctx, "SELECT deleted_at IS NOT NULL FROM webhooks WHERE id = $1", want.hook.ID).Scan(&deleted); err != nil || deleted {
			t.Errorf("webhook %s stored deleted %v, %v; want undeleted", want.hook.ID, deleted, err)
		}
	}
}

// A workspace's list (M8 P2b spec §2.8, §2.9): its undeleted webhooks, the
// newest created first and, at one moment, by id descending, each read in
// full; not one deleted, the newest of them, nor another workspace's. The
// webhooks at one moment are written in neither id order, so an order by
// the moment alone fails here. A workspace without one lists none.
func TestTheListNewestFirstThenByID(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	at := now.Add(-time.Hour)
	listed := []domain.Webhook{hook(30, w.workspace, w.owner, at), hook(20, w.workspace, w.deleter, at), hook(10, w.workspace, w.owner, at),
		hook(5, w.workspace, w.owner, now.Add(-2*time.Hour))}
	insertHooks(t, s, listed[1], listed[2], listed[0], listed[3], hook(40, w.workspace, w.owner, now.Add(-time.Minute)), hook(50, w.other, w.owner, now))
	if err := s.DeleteWebhook(ctx, numberedID(40), now, w.owner); err != nil {
		t.Fatal(err)
	}
	if got, err := s.ListWebhooks(ctx, w.workspace); err != nil || !reflect.DeepEqual(got, listed) {
		t.Fatalf("the workspace's list %v, %v; want %v, each in full", hookIDs(got), err, hookIDs(listed))
	}
	if got, err := s.ListWebhooks(ctx, w.other); err != nil || !slices.Equal(hookIDs(got), []uuid.UUID{numberedID(50)}) {
		t.Fatalf("another workspace's list %v, %v; want its one", hookIDs(got), err)
	}
	if got, err := s.ListWebhooks(ctx, uuid.NewV7()); err != nil || got == nil || len(got) != 0 {
		t.Fatalf("no webhooks %#v, %v; want an empty list", got, err)
	}
}

// A webhook is read by its id without a lock, and is not found when it is
// deleted or not there; the read takes no lock, so another transaction's
// FOR UPDATE NOWAIT goes through. Under a write's locks it is read locked
// FOR UPDATE (M8 P2b spec §2.8, §2.9): another transaction's FOR UPDATE
// NOWAIT fails, and so does its FOR KEY SHARE NOWAIT, which FOR NO KEY
// UPDATE would let through; the unlocked read does not wait for it.
func TestReadAndLockAWebhook(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	live, gone := hook(1, w.workspace, w.owner, now.Add(-time.Hour)), hook(2, w.workspace, w.owner, now.Add(-time.Hour))
	insertHooks(t, s, live, gone)
	if err := s.DeleteWebhook(ctx, gone.ID, now, w.owner); err != nil {
		t.Fatal(err)
	}
	for _, id := range []uuid.UUID{gone.ID, uuid.NewV7()} {
		if _, ok, err := s.FindWebhook(ctx, id); ok || err != nil {
			t.Fatalf("read %s: found %v, %v; want none", id, ok, err)
		}
	}
	err := postgres.NewTxManager(pool, time.Second).WithinTx(ctx, func(txctx context.Context) error {
		for _, id := range []uuid.UUID{gone.ID, uuid.NewV7()} {
			if _, ok, err := s.LockWebhook(txctx, id); ok || err != nil {
				t.Fatalf("locked %s: found %v, %v; want none", id, ok, err)
			}
		}
		if got, ok, err := s.FindWebhook(txctx, live.ID); err != nil || !ok || !reflect.DeepEqual(got, live) {
			t.Fatalf("read in a transaction %+v, %v, %v; want %+v", got, ok, err, live)
		}
		if _, err := pool.Exec(pgtest.Soon(t), "SELECT 1 FROM webhooks WHERE id = $1 FOR UPDATE NOWAIT", live.ID); err != nil {
			t.Fatalf("FOR UPDATE NOWAIT after an unlocked read: %v; want it to go through", err)
		}
		got, ok, err := s.LockWebhook(txctx, live.ID)
		if err != nil || !ok || !reflect.DeepEqual(got, live) {
			t.Fatalf("locked %+v, %v, %v; want %+v", got, ok, err, live)
		}
		for _, lock := range []string{"FOR UPDATE", "FOR KEY SHARE"} {
			if _, err := pool.Exec(pgtest.Soon(t), "SELECT 1 FROM webhooks WHERE id = $1 "+lock+" NOWAIT", live.ID); !postgres.LockNotAvailable(err) {
				t.Errorf("%s NOWAIT while locked: %v; want lock_not_available", lock, err)
			}
		}
		if got, ok, err := s.FindWebhook(pgtest.Soon(t), live.ID); err != nil || !ok || got.ID != live.ID {
			t.Fatalf("unlocked read while locked: %v, %v", ok, err)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

// Two undeleted webhooks of a workspace never have one URL (M8 P2b spec
// §2.9, R11): a creation or a change to the URL another has is
// domain.ErrURLTaken, by the partial unique index, and writes nothing.
// Another workspace's webhook may have it, and so may a new one once the
// first is deleted. Another failure of a write, a workspace that is not
// there, is not taken for it.
func TestAURLIsTakenByAnUndeletedWebhookOfTheWorkspaceOnly(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	first := hook(1, w.workspace, w.owner, now)
	insertHooks(t, s, first)
	again := hook(2, w.workspace, w.owner, now)
	again.URL = first.URL
	if err := s.InsertWebhook(ctx, again, sealed); !errors.Is(err, domain.ErrURLTaken) {
		t.Fatalf("a second creation of %s = %v; want %v", first.URL, err, domain.ErrURLTaken)
	}
	if _, ok, err := s.FindWebhook(ctx, again.ID); ok || err != nil {
		t.Fatalf("the refused creation stored: %v, %v", ok, err)
	}
	elsewhere := hook(3, w.other, w.owner, now)
	elsewhere.URL = first.URL
	insertHooks(t, s, elsewhere)
	moved := hook(4, w.workspace, w.owner, now)
	insertHooks(t, s, moved)
	before := rowsOf(t, pool, nil, moved.ID)
	change := app.Change{ID: moved.ID, URL: first.URL, Issue: true, Active: true, OwnerID: w.owner, UpdatedAt: now, UpdatedByID: &w.owner}
	if err := s.UpdateWebhook(ctx, change); !errors.Is(err, domain.ErrURLTaken) {
		t.Fatalf("a change to %s = %v; want %v", first.URL, err, domain.ErrURLTaken)
	}
	if after := rowsOf(t, pool, nil, moved.ID); !slices.Equal(after, before) {
		t.Fatalf("the refused change wrote\n%q\nwant\n%q", after, before)
	}
	if err := s.DeleteWebhook(ctx, first.ID, now, w.owner); err != nil {
		t.Fatal(err)
	}
	insertHooks(t, s, again)
	if err := s.UpdateWebhook(ctx, app.Change{ID: moved.ID, URL: "https://hooks.example/moved", Active: true, OwnerID: w.owner, UpdatedAt: now,
		UpdatedByID: &w.owner}); err != nil {
		t.Fatalf("a change to a free URL: %v", err)
	}
	nowhere := hook(5, uuid.NewV7(), w.owner, now)
	if err := s.InsertWebhook(ctx, nowhere, sealed); err == nil || errors.Is(err, domain.ErrURLTaken) {
		t.Fatalf("a creation in no workspace = %v; want the write's own error", err)
	}
}

// A change writes its columns of that one undeleted webhook (M8 P2b spec
// §2.9, re-105 I4): its URL, five kinds, whether it is on, why not and its
// failures and their moment (M8 P2d spec §2.3), its owner and its last
// change. Its sealed secret and key id
// stay byte for byte, and so do its creation, its neighbour and a deleted
// one, which a change of it leaves as it was.
func TestAChangeWritesItsColumnsAndNeverTheSecret(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	target, neighbour, gone := hook(1, w.workspace, w.owner, now.Add(-time.Hour)), hook(2, w.workspace, w.owner, now.Add(-time.Hour)),
		hook(3, w.workspace, w.owner, now.Add(-time.Hour))
	insertHooks(t, s, target, neighbour, gone)
	if err := s.DeleteWebhook(ctx, gone.ID, now.Add(-time.Minute), w.owner); err != nil {
		t.Fatal(err)
	}
	ciphertext, key := secretOf(t, pool, target.ID)
	others := rowsOf(t, pool, nil, neighbour.ID, gone.ID)
	change := app.Change{ID: target.ID, URL: "https://hooks.example:8443/changed?x=1", Project: true, Cycle: true, Module: true, IssueComment: true,
		DisabledReason: domain.DisabledOwnerNotAdmin, ConsecutiveFailures: 4, FailingSince: new(now.Add(-time.Minute)), OwnerID: w.deleter, UpdatedAt: now,
		UpdatedByID: &w.deleter}
	if err := s.UpdateWebhook(ctx, change); err != nil {
		t.Fatal(err)
	}
	want := target
	want.URL, want.Project, want.Issue, want.Cycle, want.Module, want.IssueComment = change.URL, true, false, true, true, true
	want.Active, want.DisabledReason, want.ConsecutiveFailures, want.FailingSince = false, change.DisabledReason, change.ConsecutiveFailures, change.FailingSince
	want.OwnerID, want.UpdatedAt, want.UpdatedByID = w.deleter, now, &w.deleter
	if got := found(t, s, target.ID); !reflect.DeepEqual(got, want) {
		t.Errorf("changed %+v\nwant %+v", got, want)
	}
	if gotCiphertext, gotKey := secretOf(t, pool, target.ID); !bytes.Equal(gotCiphertext, ciphertext) || !bytes.Equal(gotKey, key) {
		t.Errorf("a change left the secret %x under %x; want %x under %x, byte for byte", gotCiphertext, gotKey, ciphertext, key)
	}
	change.ID = gone.ID
	if err := s.UpdateWebhook(ctx, change); err != nil {
		t.Fatal(err)
	}
	if got := rowsOf(t, pool, nil, neighbour.ID, gone.ID); !slices.Equal(got, others) {
		t.Errorf("the neighbour and the deleted one\n%q\nwant them as they were\n%q", got, others)
	}
}

// A new secret writes its columns of that one undeleted webhook (M8 P2b
// spec §2.9, re-105 I4): its sealed secret and key id, both new, its
// owner, whether it is on, why not and its failures and their moment (M8
// P2d spec §2.3), and its last change.
// Its URL, its kinds and its creation stay, and so do its neighbour and a
// deleted one, which a new secret of it leaves as it was.
func TestANewSecretWritesItsColumnsOnly(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	target, neighbour, gone := hook(1, w.workspace, w.owner, now.Add(-time.Hour)), hook(2, w.workspace, w.owner, now.Add(-time.Hour)),
		hook(3, w.workspace, w.owner, now.Add(-time.Hour))
	target.Project, target.Module, target.Active, target.DisabledReason, target.ConsecutiveFailures = true, true, false, domain.DisabledSecretUnavailable, 3
	target.FailingSince = new(now.Add(-time.Minute))
	insertHooks(t, s, target, neighbour, gone)
	if err := s.DeleteWebhook(ctx, gone.ID, now.Add(-time.Minute), w.owner); err != nil {
		t.Fatal(err)
	}
	others := rowsOf(t, pool, nil, neighbour.ID, gone.ID)
	renewed := app.NewSecret{ID: target.ID, Sealed: bytes.Repeat([]byte{0x02}, 80), KeyID: [16]byte{0xcd, 1, 2, 3}, OwnerID: w.deleter, Active: true,
		UpdatedAt: now, UpdatedByID: &w.deleter}
	if err := s.RegenerateSecret(ctx, renewed); err != nil {
		t.Fatal(err)
	}
	want := target
	want.SecretKeyID, want.OwnerID, want.Active, want.DisabledReason, want.ConsecutiveFailures, want.FailingSince = renewed.KeyID, w.deleter, true, "", 0, nil
	want.UpdatedAt, want.UpdatedByID = now, &w.deleter
	if got := found(t, s, target.ID); !reflect.DeepEqual(got, want) {
		t.Errorf("renewed %+v\nwant %+v", got, want)
	}
	if ciphertext, key := secretOf(t, pool, target.ID); !bytes.Equal(ciphertext, renewed.Sealed) || !bytes.Equal(key, renewed.KeyID[:]) {
		t.Errorf("the new secret %x under %x; want %x under %x", ciphertext, key, renewed.Sealed, renewed.KeyID)
	}
	renewed.ID = gone.ID
	if err := s.RegenerateSecret(ctx, renewed); err != nil {
		t.Fatal(err)
	}
	if got := rowsOf(t, pool, nil, neighbour.ID, gone.ID); !slices.Equal(got, others) {
		t.Errorf("the neighbour and the deleted one\n%q\nwant them as they were\n%q", got, others)
	}
}

// A deletion soft-deletes that one webhook (M8 P2b spec §2.8, §2.9): it is
// deleted and last changed at the moment by the deleter, its owner and
// every other column kept, and its neighbour stays as it was. One deleted
// already keeps its deletion.
func TestADeletionDeletesThatWebhookOnly(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	target, neighbour := hook(1, w.workspace, w.owner, now.Add(-time.Hour)), hook(2, w.workspace, w.owner, now.Add(-time.Hour))
	insertHooks(t, s, target, neighbour)
	stamp := []string{"deleted_at", "updated_at", "updated_by_id"}
	unstamped, kept := rowsOf(t, pool, stamp, target.ID), rowsOf(t, pool, nil, neighbour.ID)
	at := now.Add(-time.Minute)
	if err := s.DeleteWebhook(ctx, target.ID, at, w.deleter); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteWebhook(ctx, target.ID, now, w.owner); err != nil {
		t.Fatal(err)
	}
	var stamped bool
	if err := pool.QueryRow(ctx, "SELECT deleted_at = $2 AND updated_at = $2 AND updated_by_id = $3 FROM webhooks WHERE id = $1", target.ID, at, w.deleter).
		Scan(&stamped); err != nil || !stamped {
		t.Errorf("deleted %v, %v; want at %s by %s, the first deletion's", stamped, err, at, w.deleter)
	}
	if got := rowsOf(t, pool, stamp, target.ID); !slices.Equal(got, unstamped) {
		t.Errorf("the deleted webhook's other columns\n%q\nwant\n%q", got, unstamped)
	}
	if got := rowsOf(t, pool, nil, neighbour.ID); !slices.Equal(got, kept) {
		t.Errorf("the neighbour\n%q\nwant it as it was\n%q", got, kept)
	}
}

// A workspace's count of webhooks, which a creation is held to (M8 P2c spec R23): its undeleted ones, on or off, in the
// transaction ctx carries or on the pool; never a deleted one nor another workspace's; none for a workspace without one.
func TestCountWebhooksCountsTheWorkspacesUndeletedOnes(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	off := hook(2, w.workspace, w.owner, now)
	off.Active, off.DisabledReason = false, domain.DisabledFailures
	insertHooks(t, s, hook(1, w.workspace, w.owner, now), off, hook(3, w.workspace, w.owner, now), hook(4, w.other, w.owner, now))
	if err := s.DeleteWebhook(ctx, numberedID(3), now, w.owner); err != nil {
		t.Fatal(err)
	}
	err := postgres.NewTxManager(pool, 2*time.Second).WithinTx(ctx, func(ctx context.Context) error {
		if err := s.InsertWebhook(ctx, hook(5, w.workspace, w.owner, now), sealed); err != nil {
			t.Errorf("a creation in the transaction: %v", err)
		}
		for workspace, want := range map[uuid.UUID]int{w.workspace: 3, w.other: 1, uuid.NewV7(): 0} {
			if n, err := s.CountWebhooks(ctx, workspace); err != nil || n != want {
				t.Errorf("CountWebhooks(%s) in the transaction = %d, %v; want %d", workspace, n, err, want)
			}
		}
		return errors.New("roll back")
	})
	if err == nil {
		t.Fatal("the transaction did not roll back")
	}
	if n, err := s.CountWebhooks(ctx, w.workspace); err != nil || n != 2 {
		t.Errorf("CountWebhooks on the pool = %d, %v; want the two undeleted, one of them off", n, err)
	}
}
