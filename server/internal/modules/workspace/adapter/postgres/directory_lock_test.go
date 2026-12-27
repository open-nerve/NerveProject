package postgresadapter_test

import (
	"context"
	"testing"
	"time"
	"uuid"

	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/workspace/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// The directory's lock of a workspace's row by its slug for another module's write that must run alone in the
// workspace, a webhook's creation (M8 P2c spec R23), is the store's LockWorkspaceBySlug: FOR NO KEY UPDATE, no
// stronger, no weaker. Held, it makes a FOR SHARE of the row wait, which another write under the workspace takes, and
// lets a FOR KEY SHARE through, which a foreign key's check takes. It finds the undeleted workspace with the slug, its
// id, and neither a deleted one nor a slug no workspace has; and a workspace deleted while it waited is not found.
func TestTheDirectorysLockBySlugIsForNoKeyUpdate(t *testing.T) {
	s, pool := newStore(t)
	d := postgresadapter.NewDirectory(pool)
	alice := newAccount(t, pool, "alice@corp.com")
	acme := newWorkspace(t, s, "Acme", "acme", alice)
	gone := newWorkspace(t, s, "Gone", "gone", alice)
	exec(t, pool, "UPDATE workspaces SET deleted_at = $2 WHERE id = $1", gone.ID, now)
	tx := postgres.NewTxManager(pool, 2*time.Second)
	end := pgtest.Hold(t, tx, func(ctx context.Context) error {
		if id, found, err := d.LockWorkspaceBySlug(ctx, "acme"); err != nil || !found || id != acme.ID {
			t.Errorf("LockWorkspaceBySlug(acme) = %s, %v, %v; want acme %s", id, found, err, acme.ID)
		}
		for _, slug := range []string{"gone", "never"} {
			if id, found, err := d.LockWorkspaceBySlug(ctx, slug); err != nil || found || id != (uuid.UUID{}) {
				t.Errorf("LockWorkspaceBySlug(%s) = %s, %v, %v; want not found", slug, id, found, err)
			}
		}
		return nil
	})
	for mode, waits := range map[string]bool{"FOR SHARE": true, "FOR KEY SHARE": false} {
		_, err := pool.Exec(pgtest.Soon(t), "SELECT 1 FROM workspaces WHERE id = $1 "+mode+" NOWAIT", acme.ID)
		if postgres.LockNotAvailable(err) != waits || (!waits && err != nil) {
			t.Errorf("%s NOWAIT of acme under the directory's lock = %v; want it to wait %v", mode, err, waits)
		}
	}
	if err := end(); err != nil {
		t.Fatal(err)
	}

	end = pgtest.Hold(t, tx, func(ctx context.Context) error {
		if _, err := noKeyUpdate.take(ctx, s, named{"acme", acme.ID}); err != nil {
			return err
		}
		return s.DeleteWorkspace(ctx, acme.ID, alice, now)
	})
	type answer struct {
		id    uuid.UUID
		found bool
		err   error
	}
	done := make(chan answer, 1)
	go func() {
		var a answer
		a.err = tx.WithinTx(context.Background(), func(ctx context.Context) error {
			var err error
			a.id, a.found, err = d.LockWorkspaceBySlug(ctx, "acme")
			return err
		})
		done <- a
	}()
	pgtest.WaitForLockWaitOn(t, pool, "workspaces", 10*time.Second)
	if err := end(); err != nil {
		t.Fatal(err)
	}
	select {
	case a := <-done:
		if a.err != nil || a.found {
			t.Errorf("the lock after the deletion = %s, %v, %v; want not found", a.id, a.found, a.err)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("the lock did not end within 10s")
	}
}
