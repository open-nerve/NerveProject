package app

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

type browserLookupStore struct {
	failingGrantStore
	ApprovalPort
	DestinationPort
}

func (s browserLookupStore) GetInteraction(ctx context.Context, _ []byte, _ bool) (DelegatedInteraction, error) {
	g := s.grant
	raw, err := json.Marshal(AuthorizationRequest{Issuer: g.Issuer, ClientID: g.ClientID, ClientDigest: g.ClientDigest, Redirect: g.RedirectUri})
	if err != nil {
		return DelegatedInteraction{}, err
	}
	return DelegatedInteraction{Request: raw, Browser: Browser(ctx), ExpiresAt: g.ExpiresAt}, s.fault("interaction")
}

func (s browserLookupStore) ListGrants(context.Context, uuid.UUID, time.Time) ([]DelegatedGrant, error) {
	return []DelegatedGrant{s.grant}, s.fault("list")
}

func (s browserLookupStore) Locate(_ context.Context, _ uuid.UUID, id uuid.UUID) (ApprovalRecord, error) {
	g := s.grant
	return ApprovalRecord{ID: id, Grant: g.ID, User: g.UserID, WorkspaceID: g.WorkspaceID, ConnectionID: g.ConnectionID, Version: g.Version, Client: g.ClientID, Resource: g.Resource, Issuer: g.Issuer}, nil
}

func TestDelegationBrowserPrechecksKeepOutagesDistinctFromDenials(t *testing.T) {
	const callback = "https://client.example/callback"
	actor := shared.Actor{UserID: uuid.NewV7(), SessionID: uuid.NewV7()}
	ctx := WithBrowser(shared.WithActor(t.Context(), actor), NewLocator())
	now := time.Now()
	g := DelegatedGrant{
		ID: uuid.NewV7(), ConnectionID: uuid.NewV7(), Version: 1, UserID: actor.UserID, WorkspaceID: uuid.NewV7(),
		Issuer: "https://nerve.example", Resource: "https://nerve.example/api/mcp", ClientID: "dcr-test",
		ClientDigest: "prior", RedirectUri: callback, ExpiresAt: now.Add(time.Minute),
	}
	store := browserLookupStore{failingGrantStore: failingGrantStore{grant: g}}
	s := Delegations{Enabled: true, Issuer: g.Issuer, Store: &store, Reviews: &store, Destinations: &store, Clock: sharedtest.Clock{At: now}}
	check := func(where string, err, want error) {
		t.Helper()
		if !errors.Is(err, want) {
			t.Errorf("%s %s returned %v, want %v", where, store.step, err, want)
		}
	}
	for _, step := range []string{"client", "interaction", "grant", "list"} {
		for _, cause := range []error{ErrNotFound, context.DeadlineExceeded, errors.New("private storage detail")} {
			store.step, store.err = step, cause
			want := shared.ServerBusy(time.Second)
			if cause == ErrNotFound {
				want = shared.Forbidden()
			}
			clients, err := NewRegisteredClients(ClientPolicy{DCRRedirectURIs: []string{callback}, Store: bindingStore{err: store.fault("client")}, Now: time.Now})
			if err != nil {
				t.Fatal(err)
			}
			s.Clients = clients
			if step == "interaction" || step == "client" {
				_, err := s.Present(ctx, NewLocator())
				check("consent", err, want)
			}
			if step == "grant" || step == "client" {
				_, _, err := s.PresentApproval(ctx, uuid.NewV7())
				check("approval", err, want)
			}
			if step == "list" || step == "client" {
				token := disconnectToken(Browser(ctx), actor, g.ConnectionID, g.Version, now.Add(time.Minute).Unix())
				_, err := s.PrepareDestination(ctx, g.ConnectionID, g.Version, token, DestinationInput{Action: "create", URL: "https://hook.example/"})
				check("destination", err, want)
			}
		}
	}
}
