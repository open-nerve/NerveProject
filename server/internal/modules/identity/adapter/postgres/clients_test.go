package postgresadapter_test

import (
	"context"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
)

func TestPublicRegistrationPersistenceAndQuota(t *testing.T) {
	store, pool := newStore(t)
	const callback = "https://agent.example.org/callback"
	newRegistry := func() *app.RegisteredClients {
		c, err := app.NewRegisteredClients(app.ClientPolicy{Store: store, DCRRedirectURIs: []string{callback}, Now: func() time.Time { return now }})
		if err != nil {
			t.Fatal(err)
		}
		return c
	}
	ctx := t.Context()
	p := app.ClientRegistration{Name: "Test Agent", Method: "none", RedirectURIs: []string{callback}}
	first, err := newRegistry().Register(ctx, p)
	if err != nil || first.ID == "" || first.Verified || first.Multiple {
		t.Fatal("registration failed")
	}
	current, err := newRegistry().Revalidate(ctx, first.ID, callback, first.Digest)
	if err != nil || current.Name != first.Name || current.ID != first.ID {
		t.Fatal("registration did not survive restart")
	}
	if err := store.RegisterOAuthClient(ctx, app.ClientRegistration{ID: first.ID, Name: "Replacement", RedirectURIs: []string{callback}, Scopes: []string{"nerve.read"}}, now); err == nil {
		t.Fatal("client overwritten")
	}
	if _, err := pool.Exec(ctx, `UPDATE oauth_clients SET disabled_at = $1 WHERE id=$2`, now, first.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := newRegistry().Authenticate(ctx, first.ID, "none", ""); err == nil {
		t.Fatal("disabled client authenticated")
	}
	// Leave a single slot. Contending registrations must never exceed the cap.
	if _, err := pool.Exec(ctx, `INSERT INTO oauth_clients(id,slot,name,redirect_uris,scopes,created_at)
 SELECT 'dcr-'||repeat('0',20)||n::text,n,'test',ARRAY[$1::text],ARRAY['nerve.read'],$2 FROM generate_series(2,255) AS n`, callback, now); err != nil {
		t.Fatal(err)
	}
	start := make(chan struct{})
	result := make(chan error, 4)
	c := newRegistry()
	for range 4 {
		go func(ctx context.Context) {
			<-start
			_, err := c.Register(ctx, p)
			result <- err
		}(ctx)
	}
	close(start)
	var success int
	for range 4 {
		if <-result == nil {
			success++
		}
	}
	if success != 1 {
		t.Fatalf("concurrent registrations succeeded %d times", success)
	}
}
