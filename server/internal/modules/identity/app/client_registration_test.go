package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"testing"
	"time"
)

func TestMCPRegisteredClients(t *testing.T) {
	const url = "http://127.0.0.1/cb"
	const fixed = "https://client.example.org/callback?source=app"
	const value = "synthetic-client-secret-for-p2-tests-only"
	h := sha256.Sum256([]byte(value))
	c, err := NewRegisteredClients(ClientPolicy{Configured: []ClientRegistration{
		{ID: "native", Name: "Local", Native: true, Method: "none", RedirectURIs: []string{url}},
		{ID: "secret", Name: "Confidential", Method: "client_secret_basic", RedirectURIs: []string{fixed}, SecretSHA256: hex.EncodeToString(h[:])},
	}})
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		id, redirect string
		ok           bool
	}{
		{"native", "http://127.0.0.1:49580/cb", true}, {"native", "http://127.0.0.2:49580/cb", false}, {"native", "http://127.0.0.1:1/cb/", false},
		{"native", "http://localhost:49580/cb", false}, {"native", "http://127.0.0.1:65536/cb", false}, {"native", "http://127.0.0.1/cb#fragment", false},
		{"secret", fixed, true}, {"secret", fixed + "&next=https://other.example", false}, {"secret", "https://client.example.org:443/callback?source=app", false},
		{"secret", "https://evil.client.example.org/callback?source=app", false}, {"other", fixed, false},
	} {
		_, err := c.Resolve(t.Context(), tc.id, tc.redirect)
		if (err == nil) != tc.ok {
			t.Errorf("unexpected callback decision for %s", tc.id)
		}
	}
	for _, tc := range []struct {
		id, method, secret string
		ok                 bool
	}{
		{"native", "none", "", true}, {"native", "client_secret_basic", value, false}, {"secret", "none", "", false}, {"secret", "client_secret_basic", value, true},
		{"secret", "client_secret_basic", "wrong", false}, {"secret", "client_secret_post", value, false},
	} {
		_, err := c.Authenticate(t.Context(), tc.id, tc.method, tc.secret)
		if (err == nil) != tc.ok {
			t.Error("incorrect authentication decision")
		}
	}
}

func TestMCPChangedDocument(t *testing.T) {
	const id = "https://agent.example.org/oauth.json"
	const callback = "https://agent.example.org/cb"
	now := time.Unix(100, 0)
	doc := ClientRegistration{ID: id, Name: "Agent", RedirectURIs: []string{callback}, Method: "none"}
	var calls int
	var denied bool
	c, err := NewRegisteredClients(ClientPolicy{Now: func() time.Time { return now }, LoadDocument: func(context.Context, string) (ClientRegistration, time.Duration, error) {
		calls++
		if denied {
			return ClientRegistration{}, 0, errors.New("connection denied")
		}
		return doc, time.Hour, nil
	}})
	if err != nil {
		t.Fatal(err)
	}
	original, err := c.Resolve(t.Context(), id, callback)
	if err != nil || original.Digest == "" || original.Verified {
		t.Fatal("unverified document rejected or trusted")
	}
	if _, err := c.Resolve(t.Context(), id, callback); err != nil || calls != 1 {
		t.Fatal("no bounded cache")
	}
	doc.Name = "Different"
	if _, err := c.Revalidate(t.Context(), id, callback, original.Digest); err == nil {
		t.Fatal("metadata change missed")
	}
	doc.Name = "Agent"
	doc.RedirectURIs = []string{callback + "-different"}
	if _, err := c.Revalidate(t.Context(), id, callback, original.Digest); err == nil {
		t.Fatal("changed redirect accepted")
	}
	doc.ID = id + "-other"
	if _, err := c.Resolve(t.Context(), id, doc.RedirectURIs[0]); err == nil {
		t.Fatal("wrong client id accepted")
	}
	doc.ID = id
	doc.RedirectURIs = []string{callback}
	if _, err := c.Resolve(t.Context(), id, callback); err != nil {
		t.Fatal(err)
	}
	denied = true
	now = now.Add(time.Minute)
	if _, err := c.Resolve(t.Context(), id, callback); err == nil {
		t.Fatal("expired cache fallback")
	}
	if _, err := c.Resolve(t.Context(), "https://127.0.0.1/c", callback); err == nil {
		t.Fatal("accepted local metadata")
	}
}
