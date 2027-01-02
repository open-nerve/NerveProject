package postgresadapter_test

import (
	"crypto/sha256"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
)

func TestOAuthBatchCleanupPreservesLiveBindings(t *testing.T) {
	t.Parallel()
	repo, pool := newStore(t)
	ctx := t.Context()
	at := time.Now().UTC().Truncate(time.Microsecond)
	for i := 0; i < 4; i++ {
		key := sha256.Sum256([]byte{byte(i)})
		b, err := repo.RegisterBrowser(ctx, key[:], at.Add(-40*24*time.Hour))
		if err != nil {
			t.Fatal(err)
		}
		expires := at
		if i == 3 {
			expires = at.Add(time.Minute)
		}
		if err := repo.CreateInteraction(ctx, app.DelegatedInteraction{HandleHash: key[:], Browser: b.Locator, Generation: b.Generation, Request: []byte("{}"), ExpiresAt: expires}); err != nil {
			t.Fatal(err)
		}
	}
	for want := 3; want >= 1; want-- {
		if _, err := repo.DeleteExpiredSessions(ctx, at, 1); err != nil {
			t.Fatal(err)
		}
		var interactions, browsers int
		if err := pool.QueryRow(ctx, "SELECT (SELECT count(*) FROM oauth_interactions),(SELECT count(*) FROM oauth_browsers)").Scan(&interactions, &browsers); err != nil || interactions != want || browsers != want {
			t.Fatal(interactions, browsers, want, err)
		}
	}
	key := sha256.Sum256([]byte{3})
	if _, err := repo.GetInteraction(ctx, key[:], false); err != nil {
		t.Fatal("live binding removed", err)
	}
}
