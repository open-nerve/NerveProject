package bootstrap

import (
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/local"
	assetpg "github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/storagetest"
	assetapp "github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
	assetdomain "github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

// recoverAssetRows runs a whole sweep of w's files at the business moment at,
// over a storage of its own: what it is about is the rows.
func recoverAssetRows(t *testing.T, w issueWorld, at time.Time) {
	t.Helper()
	objects, err := local.New(local.Config{Root: t.TempDir(), SizeLimit: assetdomain.MaxObjectSize}, local.Deps{UploadMAC: storagetest.MAC("upload"), ReadMAC: storagetest.MAC("read"), RuntimeNow: time.Now})
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if err := objects.Close(); err != nil {
			t.Error(err)
		}
	}()
	sweepAssets(t, w, objects, at, time.Now)
}

// sweepAssets runs a whole sweep of w's files over objects, at the business
// moment at and by runtimeNow's clock.
func sweepAssets(t *testing.T, w issueWorld, objects *local.Store, at time.Time, runtimeNow func() time.Time) {
	t.Helper()
	rows := assetpg.New(w.pool)
	parents := assetParentReader{workspaces: workspace.Provide(w.pool).AssetParents, projects: project.Provide(w.pool).AssetParents, issues: issue.Provide(w.pool).AssetParents}
	uc := assetapp.NewCleanup(assetapp.CleanupDeps{Rows: rows, References: rows, Locks: rows, Writer: rows, Parents: parents, Objects: objects, Inventory: objects, Temporary: objects, Tx: postgres.NewTxManager(w.pool, time.Second), Clock: clockAt(at), RuntimeNow: runtimeNow, Batch: 2, Budget: time.Minute, OperationTimeout: time.Minute, PurgeAfter: 60 * 24 * time.Hour})
	var cursor assetapp.SweepCursor
	for page := 0; page < 100; page++ {
		r, err := uc.Execute(t.Context(), cursor)
		if err != nil {
			t.Fatal(err)
		}
		if r.Complete {
			return
		}
		cursor = r.Cursor
	}
	t.Fatal("asset recovery did not converge")
}
