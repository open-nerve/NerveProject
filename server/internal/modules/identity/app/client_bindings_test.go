package app

import (
	"context"
	"errors"
	"testing"
	"time"
)

type bindingStore struct {
	ClientRegistration
	err error
}

func (s bindingStore) RegisterOAuthClient(context.Context, ClientRegistration, time.Time) error {
	return errors.New("unexpected registration")
}
func (s bindingStore) RegisteredOAuthClient(context.Context, string) (ClientRegistration, error) {
	return s.ClientRegistration, s.err
}

func TestClientBindingReconciliation(t *testing.T) {
	const remote = "https://agent.example/client.json"
	const callback = "https://agent.example/callback"
	c := ClientRegistration{ID: "pre", Name: "Agent", RedirectURIs: []string{callback}, Method: "none"}
	dynamic := c
	dynamic.ID = "dcr-public"
	p := ClientPolicy{Configured: []ClientRegistration{c}, DCRRedirectURIs: []string{callback}, Store: bindingStore{ClientRegistration: dynamic}, Now: time.Now,
		LoadDocument: func(context.Context, string) (ClientRegistration, time.Duration, error) {
			t.Fatal("network dependency during startup")
			return ClientRegistration{}, 0, nil
		}}
	pre := ClientBinding{ID: c.ID, Digest: registered(c, true).Digest}
	dcr := ClientBinding{ID: dynamic.ID, Digest: registered(dynamic, false).Digest}
	cimd := ClientBinding{ID: remote, Digest: "remote-version"}
	for _, tt := range []struct {
		p       ClientPolicy
		binding ClientBinding
		want    bool
	}{
		{p, pre, true}, {p, dcr, true}, {p, cimd, true},
		{p, ClientBinding{ID: c.ID, Digest: "different"}, false},
		{p, ClientBinding{ID: c.ID, Digest: ""}, false},
		{p, ClientBinding{ID: "missing", Digest: pre.Digest}, false},
		{ClientPolicy{}, pre, false}, {ClientPolicy{}, dcr, false}, {ClientPolicy{}, cimd, false},
	} {
		clients, err := NewRegisteredClients(tt.p)
		if err != nil {
			t.Fatal(err)
		}
		ok, err := clients.keepsBinding(t.Context(), tt.binding)
		if err != nil || ok != tt.want {
			t.Fatal("unexpected binding status")
		}
	}
	p.Store = bindingStore{err: ErrNotFound}
	clients, err := NewRegisteredClients(p)
	if err != nil {
		t.Fatal(err)
	}
	if ok, err := clients.keepsBinding(t.Context(), dcr); err != nil || ok {
		t.Fatal("disabled dynamic registration remained effective")
	}
	p.Store = bindingStore{err: context.DeadlineExceeded}
	clients, err = NewRegisteredClients(p)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := clients.keepsBinding(t.Context(), dcr); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatal("storage outage mistaken for client removal")
	}
}
