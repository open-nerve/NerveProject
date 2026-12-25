package postgresadapter

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

func TestAssetCleanupBudgetResumesInsidePage(t *testing.T) {
	w := newAssetWorld(t)
	physical := w.now.Add(-25 * time.Hour)
	objects, _ := inventoryStore(t, &physical)
	old := w
	old.now = physical
	var keys []domain.ObjectKey
	for range 5 {
		keys = append(keys, old.object(t, objects, w.asset(domain.ScopeIssue), 'u').Key)
	}
	slices.Sort(keys)
	physical = w.now
	deleted := 0
	faulting := faultingCleanupObjects{objects, deleteObjectFunc(func(ctx context.Context, key domain.ObjectKey) error {
		if _, inside := postgres.Tx(ctx); inside || w.pool.Stat().AcquiredConns() != 0 {
			t.Fatal("inventory Delete holds database resources")
		}
		if deleted == 1 {
			<-ctx.Done()
			return ctx.Err()
		}
		deleted++
		return objects.Delete(ctx, key)
	})}
	d := w.cleanupDeps(faulting, nil, w.now)
	d.Batch, d.Budget = 3, time.Second
	first, err := app.NewCleanup(d).Execute(t.Context(), app.SweepCursor{})
	if err != nil || first.Complete || first.Removed != 1 || first.Failed != 0 || first.Cursor.Stage != "objects" || first.Cursor.Token != "" || first.Cursor.ObjectAfter != keys[0] {
		t.Fatalf("budget lost partial page: %+v %v", first, err)
	}
	assertInventoryObject(t, objects, keys[1], true)
	second, err := w.cleanup(objects, nil, w.now).Execute(t.Context(), first.Cursor)
	if err != nil || !second.Complete || second.Removed != 4 {
		t.Fatalf("resume: %+v %v", second, err)
	}
	for _, key := range keys {
		assertInventoryObject(t, objects, key, false)
	}
}

func TestAssetCleanupLateBytesAfterAcknowledgement(t *testing.T) {
	w := newAssetWorld(t)
	physical := w.now
	objects, _ := inventoryStore(t, &physical)
	a := w.asset(domain.ScopeIssue)
	a.Metadata.Origin = domain.OriginUpload
	a.CreatedAt = w.now.Add(-8 * 24 * time.Hour)
	u, _ := domain.NewObjectKey('u', a.ID, uuid.NewV7())
	o, _ := domain.NewObjectKey('o', a.ID, uuid.NewV7())
	record := domain.ObjectRecord{Key: u, Phase: domain.ObjectActive, SafeAfter: w.now.Add(-time.Minute), Size: 3, ContentType: a.ContentType}
	a.Metadata.Staging = &record
	sealed := record
	sealed.Key = o
	a.Metadata.Candidates = []domain.Candidate{{ObjectRecord: sealed, LeaseUntil: w.now.Add(-2 * time.Minute)}}
	if _, err := w.store.CreateAsset(t.Context(), a); err != nil {
		t.Fatal(err)
	}
	result, err := w.cleanup(objects, nil, w.now).Execute(t.Context(), app.SweepCursor{})
	if err != nil || !result.Complete || result.Removed != 2 {
		t.Fatalf("missing object acknowledgement: %+v %v", result, err)
	}
	// Storage-boundary crash fixture: materialize those exact old keys after
	// acknowledgement. This does not claim an expired public grant is accepted.
	if err := objects.Put(t.Context(), domain.UploadGrant{Key: u, Size: 3, ContentType: a.ContentType, ExpiresAt: physical.Add(time.Minute)}, strings.NewReader("abc")); err != nil {
		t.Fatal(err)
	}
	info, err := objects.Inspect(t.Context(), u)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := objects.Seal(t.Context(), u, o, info.ETag); err != nil {
		t.Fatal(err)
	}
	for _, offset := range []time.Duration{0, 24 * time.Hour, 24*time.Hour + time.Microsecond} {
		physical = w.now.Add(offset)
		current := w
		current.now = physical
		r, err := current.cleanup(objects, nil, w.now.Add(61*24*time.Hour)).Execute(t.Context(), app.SweepCursor{})
		if err != nil || !r.Complete {
			t.Fatalf("late cycle %s: %+v %v", offset, r, err)
		}
		assertInventoryObject(t, objects, u, offset <= 24*time.Hour)
		assertInventoryObject(t, objects, o, offset <= 24*time.Hour)
		got, err := w.store.FindAsset(t.Context(), a.ID)
		if err != nil || got.Metadata.Staging != nil || got.Metadata.Final != nil || len(got.Metadata.Candidates) != 0 || got.DeletedAt == nil {
			t.Fatalf("late key was re-adopted: %+v %v", got, err)
		}
	}
}

// An object that cannot be deleted does not keep the sweep from the ones
// behind it, neither among the assets' own nor among the orphans: every
// cycle would stop at it again. The sweep ends complete, telling how many
// it passed over and what the first one failed with, and the next cycle
// tries them again.
func TestAssetCleanupGoesOnPastAnObjectItCannotDelete(t *testing.T) {
	w := newAssetWorld(t)
	physical := w.now.Add(-25 * time.Hour)
	objects, _ := inventoryStore(t, &physical)
	old := w
	old.now = physical
	stamp := w.now.Add(-61 * 24 * time.Hour)
	var finals, orphans []domain.ObjectKey
	for range 3 {
		a := w.asset(domain.ScopeIssue)
		a.Uploaded, a.DeletedAt = true, &stamp
		final := old.object(t, objects, a, 'o')
		a.Metadata.Final = &final
		if _, err := w.store.CreateAsset(t.Context(), a); err != nil {
			t.Fatal(err)
		}
		finals = append(finals, final.Key)
		orphans = append(orphans, old.object(t, objects, w.asset(domain.ScopeIssue), 'u').Key)
	}
	slices.Sort(finals)
	slices.Sort(orphans)
	physical = w.now
	stuck := map[domain.ObjectKey]error{finals[0]: errors.New("the first final is held"), orphans[0]: errors.New("the first orphan is held")}
	faulting := faultingCleanupObjects{objects, deleteObjectFunc(func(ctx context.Context, key domain.ObjectKey) error {
		if err := stuck[key]; err != nil {
			return err
		}
		return objects.Delete(ctx, key)
	})}
	r, err := w.cleanup(faulting, nil, w.now).Execute(t.Context(), app.SweepCursor{})
	if err != nil || !r.Complete || r.Removed != 4 || r.Failed != 2 || r.Failure != "the first final is held" {
		t.Fatalf("sweep past two stuck objects: %+v %v", r, err)
	}
	for _, keys := range [][]domain.ObjectKey{finals, orphans} {
		assertInventoryObject(t, objects, keys[0], true)
		assertInventoryObject(t, objects, keys[1], false)
		assertInventoryObject(t, objects, keys[2], false)
	}
	r, err = w.cleanup(objects, nil, w.now).Execute(t.Context(), app.SweepCursor{})
	if err != nil || !r.Complete || r.Removed != 2 || r.Failed != 0 || r.Failure != "" {
		t.Fatalf("next cycle: %+v %v", r, err)
	}
}

// An entry that is not nerve's in the objects' directory, here a NAS's own
// folder, keeps the store from telling what is an orphan: none is deleted,
// nor is the entry. The temporary files behind that stage are cleaned all
// the same, and the sweep tells of it, and which entry it is.
func TestAssetCleanupGoesOnPastAnInventoryItCannotRead(t *testing.T) {
	w := newAssetWorld(t)
	physical := w.now.Add(-25 * time.Hour)
	objects, root := inventoryStore(t, &physical)
	old := w
	old.now = physical
	orphan := old.object(t, objects, w.asset(domain.ScopeIssue), 'u').Key
	temporary := inventoryTemporary(t, root, physical)
	foreign := filepath.Join(root, "objects", "@eaDir")
	if err := os.Mkdir(foreign, 0700); err != nil {
		t.Fatal(err)
	}
	physical = w.now
	r, err := w.cleanup(objects, nil, w.now).Execute(t.Context(), app.SweepCursor{})
	if err != nil || !r.Complete || r.Removed != 1 || r.Failed != 1 || r.Failure != `objects: invalid local inventory entry "@eaDir"` {
		t.Fatalf("sweep past a foreign entry: %+v %v", r, err)
	}
	if _, err := os.Stat(temporary); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("old temporary remains: %v", err)
	}
	if _, err := os.Stat(foreign); err != nil {
		t.Fatalf("foreign entry touched: %v", err)
	}
	assertInventoryObject(t, objects, orphan, true)
	if err := os.Remove(foreign); err != nil {
		t.Fatal(err)
	}
	r, err = w.cleanup(objects, nil, w.now).Execute(t.Context(), app.SweepCursor{})
	if err != nil || !r.Complete || r.Removed != 1 || r.Failed != 0 {
		t.Fatalf("cycle after the entry was removed: %+v %v", r, err)
	}
	assertInventoryObject(t, objects, orphan, false)
}

// failingReferences fails the reads of the assets' rows, or the transaction
// they are read in, with the error it is.
type failingReferences struct{ error }

func (f failingReferences) LockAssets(context.Context, []uuid.UUID) ([]domain.Asset, error) {
	return nil, f.error
}
func (f failingReferences) WithinTx(context.Context, func(context.Context) error) error {
	return f.error
}

// What the database still refers to is what tells an object in use from an
// orphan. A sweep that cannot read it stops there with the error: it takes no
// object for an orphan, neither the one in use nor the one that is, and stays
// at the page, for the next run to read again. The sweeps start at the
// objects, as the job's does when its last run ended there: the stage before,
// the assets' own rows, reads the same way.
func TestAssetCleanupDeletesNoObjectWhoseReferencesItCannotRead(t *testing.T) {
	w := newAssetWorld(t)
	physical := w.now.Add(-25 * time.Hour)
	objects, _ := inventoryStore(t, &physical)
	old := w
	old.now = physical
	a := w.asset(domain.ScopeIssue)
	a.Uploaded = true
	final := old.object(t, objects, a, 'o')
	a.Metadata.Final = &final
	if _, err := w.store.CreateAsset(t.Context(), a); err != nil {
		t.Fatal(err)
	}
	orphan := old.object(t, objects, w.asset(domain.ScopeIssue), 'u').Key
	physical = w.now
	from := app.SweepCursor{Version: 1, Stage: "objects", Cutoff: w.now, RuntimeCutoff: w.now.Add(-24 * time.Hour)}
	fault := failingReferences{errors.New("the database does not answer")}
	for name, without := range map[string]func(d *app.CleanupDeps){
		"rows":        func(d *app.CleanupDeps) { d.Locks = fault },
		"transaction": func(d *app.CleanupDeps) { d.Tx = fault },
	} {
		d := w.cleanupDeps(objects, nil, w.now)
		without(&d)
		r, err := app.NewCleanup(d).Execute(t.Context(), from)
		if !errors.Is(err, fault.error) || r.Cursor != from || r.Complete || r.Removed != 0 {
			t.Errorf("a sweep without the %s: %+v %v; want it stopped where it began, with the error", name, r, err)
		}
		assertInventoryObject(t, objects, final.Key, true)
		assertInventoryObject(t, objects, orphan, true)
	}
	r, err := w.cleanup(objects, nil, w.now).Execute(t.Context(), from)
	if err != nil || !r.Complete || r.Removed != 1 || r.Failed != 0 {
		t.Fatalf("the next run from there: %+v %v; want the orphan deleted", r, err)
	}
	assertInventoryObject(t, objects, final.Key, true)
	assertInventoryObject(t, objects, orphan, false)
}

func TestAssetCleanupTemporaryErrorPreservesProgress(t *testing.T) {
	w := newAssetWorld(t)
	physical := w.now
	objects, root := inventoryStore(t, &physical)
	first := inventoryTemporary(t, root, w.now.Add(-25*time.Hour))
	second := inventoryTemporary(t, root, w.now.Add(-25*time.Hour))
	paths := []string{first, second}
	slices.Sort(paths)
	bad := filepath.Join(paths[1], "unexpected")
	if err := os.WriteFile(bad, []byte("do not delete"), 0600); err != nil {
		t.Fatal(err)
	}
	r, err := w.cleanup(objects, nil, w.now).Execute(t.Context(), app.SweepCursor{})
	if err == nil || r.Complete || r.Failed != 1 || r.Removed != 1 || r.Cursor.Stage != "tmp" || r.Cursor.Token == "" {
		t.Fatalf("temporary failure hidden: %+v %v", r, err)
	}
	if _, err := os.Stat(paths[0]); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("completed temporary not deleted: %v", err)
	}
	if _, err := os.ReadFile(bad); err != nil {
		t.Fatal("unknown layout lost", err)
	}
	if err := os.Remove(bad); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(paths[1], w.now.Add(-25*time.Hour), w.now.Add(-25*time.Hour)); err != nil {
		t.Fatal(err)
	}
	r, err = w.cleanup(objects, nil, w.now).Execute(t.Context(), r.Cursor)
	if err != nil || !r.Complete || r.Removed != 1 {
		t.Fatalf("temporary retry: %+v %v", r, err)
	}
}
