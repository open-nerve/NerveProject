package bootstrap

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/x509"
	"encoding/pem"
	"net/http"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// newKeyPEM is a new Ed25519 signing key, PKCS#8 in PEM, as
// auth.jwt.private_key_file holds one.
func newKeyPEM(t *testing.T) string {
	t.Helper()
	_, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	der, err := x509.MarshalPKCS8PrivateKey(private)
	if err != nil {
		t.Fatal(err)
	}
	return string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}))
}

// secret_available follows the signing key (M8 design 3.4, 2 K15; M8 P2b
// spec §2.11, R6, R7): alice creates a webhook in acme through the app
// signing with testKeyPEM, which then stops. The app restarts on the same
// database signing with another key, where alice signs in again: the list
// and the read answer the webhook's secret unavailable, for its key id is
// the old key's. A new secret, given under the new key, makes it available
// again in its answer, the list and the read; its row's key id is the new
// sealer's and its sealed secret opens under the new key, with its id, as
// the secret answered.
func TestANewSigningKeyLeavesAWebhooksSecretUnavailableUntilANewOne(t *testing.T) {
	t.Parallel()
	url := pgtest.NewDatabase(t)
	start := func(keyPEM string) (string, func()) {
		t.Helper()
		cfg := testConfig(t, url, false)
		cfg.Auth.JWT.PrivateKeyFile = writeFile(t, keyPEM)
		return runBuiltAppWithStop(t, buildApp(t, cfg, migrations.FS()))
	}
	before, stop := start(testKeyPEM)
	w := prepareIssueWorld(t, issueWorld{contract: apitest.Load(t), base: before, pool: openPool(t, url), tokens: map[string]string{},
		ids: map[string]uuid.UUID{}})
	h := w.newHook(t, "alice", "acme", `{"url":"http://127.0.0.1:9/signed"}`)
	stop()

	key := newKeyPEM(t)
	w.base, _ = start(key)
	var session authTokens
	decodeAnswer(t, w.send(t, "", http.MethodPost, "/api/v0/auth/login", `{"email":"alice@example.com","password":"Tr0ub4dor&3"}`, http.StatusOK),
		&session)
	w.tokens["alice"] = session.AccessToken
	reads := func(t *testing.T) (hookAnswer, hookAnswer) {
		t.Helper()
		listed := w.listedHooks(t, "alice", "acme")
		if len(listed) != 1 || listed[0].ID != h.ID {
			t.Fatalf("listed %+v; want alice's webhook alone", listed)
		}
		return listed[0], hookOf(t, w.send(t, "alice", http.MethodGet, hookPath(h.ID), "", http.StatusOK))
	}
	if listed, read := reads(t); listed.SecretAvailable || read.SecretAvailable {
		t.Errorf("under another signing key the list answered %+v, the read %+v; want its secret unavailable", listed, read)
	}

	again := hookOf(t, w.send(t, "alice", http.MethodPost, hookRegeneration(h.ID), "", http.StatusOK))
	sealer := hookSealer(t, key)
	keyID := sealer.KeyID()
	row := storedHook(t, w.pool, h.ID)
	if again.Secret == nil || !again.SecretAvailable || !bytes.Equal(row.KeyID, keyID[:]) || openedAs(sealer, row.Sealed, h.ID) != *again.Secret {
		t.Errorf("a new secret under the new key answered %+v, stored the key id %x; want it available, the new sealer's %x, opening as answered",
			again, row.KeyID, keyID)
	}
	if listed, read := reads(t); !listed.SecretAvailable || !read.SecretAvailable {
		t.Errorf("after the new secret the list answered %+v, the read %+v; want its secret available", listed, read)
	}
}
