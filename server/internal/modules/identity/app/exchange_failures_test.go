package app

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

type failingGrantStore struct {
	DelegationStore
	credential     DelegatedCredential
	grant          DelegatedGrant
	step, language string
	err            error
}

func (s failingGrantStore) GetProfile(ctx context.Context, id uuid.UUID) (domain.Profile, error) {
	if !sharedtest.InTx(ctx) || id != s.grant.UserID {
		return domain.Profile{}, errors.New("unexpected profile lookup")
	}
	return domain.Profile{Language: s.language}, s.fault("profile")
}
func (s failingGrantStore) fault(step string) error {
	if s.step == step {
		return fmt.Errorf("test lookup: %w", s.err)
	}
	return nil
}

func (s failingGrantStore) GetCredential(ctx context.Context, _ []byte) (DelegatedCredential, error) {
	if sharedtest.InTx(ctx) {
		return s.credential, s.fault("recheck")
	}
	return s.credential, s.fault("credential")
}
func (s failingGrantStore) GetGrant(context.Context, uuid.UUID) (DelegatedGrant, error) {
	return s.grant, s.fault("grant")
}
func (s failingGrantStore) LockGrant(context.Context, uuid.UUID) (DelegatedGrant, error) {
	return s.grant, s.fault("lock")
}
func (s failingGrantStore) ListProjectLimits(context.Context, uuid.UUID) ([]DelegatedProjectLimit, error) {
	return nil, s.fault("limits")
}
func (s failingGrantStore) TouchGrant(context.Context, uuid.UUID, time.Time) error {
	return s.fault("touch")
}

type lookupTargets struct {
	ConsentTargets
	store *failingGrantStore
}

func (t lookupTargets) ProtectConsentTarget(context.Context, uuid.UUID, uuid.UUID) error {
	return t.store.fault("membership")
}
func (t lookupTargets) ListConsentTargets(context.Context, uuid.UUID, string) ([]ConsentWorkspace, []ConsentRight, error) {
	return []ConsentWorkspace{{ID: t.store.grant.WorkspaceID, Rights: []string{"C.context"}}}, nil, t.store.fault("targets")
}

func TestDelegationLookupOutagesAreNotInvalidGrants(t *testing.T) {
	const callback = "https://client.example/callback"
	reg := ClientRegistration{ID: "dcr-test", Name: "test", Method: "none", RedirectURIs: []string{callback}}
	client := registered(reg, false)
	now := time.Now()
	store := failingGrantStore{
		grant: DelegatedGrant{
			ID: uuid.NewV7(), UserID: uuid.NewV7(), WorkspaceID: uuid.NewV7(), Issuer: "https://nerve.example", Resource: "https://nerve.example/api/mcp",
			ClientID: client.ID, ClientDigest: client.Digest, RedirectUri: callback, ExpiresAt: now.Add(time.Hour),
			Selection: []byte(`{"Persistent":true,"WorkspaceRights":["C.context"]}`),
		},
	}
	store.credential = DelegatedCredential{GrantID: store.grant.ID, ExpiresAt: now.Add(time.Minute)}
	service := &Delegations{
		Enabled: true, Issuer: store.grant.Issuer, Store: &store, Profiles: &store, Targets: lookupTargets{store: &store},
		Clock: sharedtest.Clock{At: now}, Tx: new(sharedtest.Tx),
	}
	request := ExchangeRequest{Client: client, Resource: store.grant.Resource, Kind: "refresh", Value: NewLocator()}
	outage := errors.New("unavailable")
	for _, step := range []string{"credential", "grant", "client", "membership", "lock", "recheck", "targets", "limits", "profile", "touch"} {
		for _, cause := range []error{outage, context.DeadlineExceeded, ErrNotFound, shared.ErrNotVisible, shared.Forbidden()} {
			store.step, store.err = step, cause
			clients, err := NewRegisteredClients(ClientPolicy{DCRRedirectURIs: reg.RedirectURIs, Store: bindingStore{ClientRegistration: reg, err: store.fault("client")}, Now: time.Now})
			if err != nil {
				t.Fatal(err)
			}
			service.Clients = clients
			want := ErrInvalidGrant
			if cause == outage || cause == context.DeadlineExceeded {
				want = cause
			}
			if step != "client" && step != "touch" && step != "profile" {
				store.credential.Kind = "refresh"
				pair, err := service.Exchange(t.Context(), request)
				if !errors.Is(err, want) || pair != (TokenPair{}) {
					t.Errorf("exchange %s (%v): got %v, want %v", step, cause, err, want)
				}
			}
			if step != "recheck" {
				store.credential.Kind = "access"
				access, err := service.Access(t.Context(), request.Value)
				if step == "profile" && IsInvalidGrant(cause) {
					var problem *shared.Error
					if !errors.As(err, &problem) || problem.Kind != shared.KindUnavailable || IsInvalidGrant(err) || access.Grant.ID != uuid.Nil() {
						t.Errorf("profile lookup wrongly revoked grant: %v", err)
					}
					continue
				}
				if !errors.Is(err, want) || access.Grant.ID != uuid.Nil() {
					t.Errorf("access %s (%v): got %v, want %v", step, cause, err, want)
				}
			}
		}
	}
	store.step = ""
	for _, persistent := range []bool{true, false} {
		store.grant.Selection = []byte(fmt.Sprintf(`{"Persistent":%t,"WorkspaceRights":["C.context"]}`, persistent))
		access, err := service.Access(t.Context(), request.Value)
		if err != nil || access.Persistent != persistent || access.Language != "en" {
			t.Fatalf("access lost consent duration: %v", err)
		}
	}
	for _, language := range []string{"zh-CN", "en", "zh-CN"} {
		store.language = language
		access, err := service.Access(t.Context(), request.Value)
		if err != nil || access.Language != language {
			t.Fatal("same access credential must follow account language", access.Language, err)
		}
	}
	store.grant.RevokedAt = &now
	if _, err := service.Access(t.Context(), request.Value); !errors.Is(err, ErrInvalidGrant) {
		t.Fatal("revoked grant accepted or reported as a temporary outage")
	}
	clients, err := NewRegisteredClients(ClientPolicy{DCRRedirectURIs: reg.RedirectURIs, Store: bindingStore{err: outage}, Now: time.Now})
	if err != nil {
		t.Fatal(err)
	}
	service.Clients = clients
	if _, err := service.Access(t.Context(), request.Value); !errors.Is(err, ErrInvalidGrant) {
		t.Fatal("registry outage masked a grant already known to be revoked")
	}
}
