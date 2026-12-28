package identity_test

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ed25519"
	"crypto/hkdf"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"io"
	"log/slog"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/signing"
)

// keyPEM is what `openssl genpkey -algorithm ed25519` writes: the key of
// the signing package's tests, for tests only.
const keyPEM = `-----BEGIN PRIVATE KEY-----
MC4CAQAwBQYDK2VwBCIEIGqen6oN2FFQjS+yPQPHLVBIW0B2O9faCmNwftOWxqyE
-----END PRIVATE KEY-----
`

// invitationMessage is "workspace-invitation" and the invitation id
// 0199a2b4-0000-7000-8000-000000000001, the message of the signing
// package's known answer.
var invitationMessage = append([]byte("workspace-invitation"), 0x01, 0x99, 0xa2, 0xb4, 0, 0, 0x70, 0, 0x80, 0, 0, 0, 0, 0, 0, 0x01)

// A purpose's MAC is the one derived for that purpose from the key loaded:
// the known answer of the signing package's test for the key of the file,
// the same for the same file, another for another key or another purpose.
func TestKeysMACIsThePurposes(t *testing.T) {
	logger := slog.New(slog.DiscardHandler)
	tagOf := func(pem []byte, purpose string) [16]byte {
		t.Helper()
		keys, err := identity.LoadKeys(pem, logger)
		if err != nil {
			t.Fatal(err)
		}
		mac, err := keys.MAC(purpose)
		if err != nil {
			t.Fatal(err)
		}
		return mac.Tag(invitationMessage)
	}
	tag := tagOf([]byte(keyPEM), "workspace-invitation")
	if hex.EncodeToString(tag[:]) != "92fab228187e6c034c4fa240218ce894" {
		t.Errorf("the workspace-invitation tag = %x, want the known answer", tag)
	}
	if tagOf([]byte(keyPEM), "workspace-invitation") != tag {
		t.Error("the same key file gives another tag")
	}
	if tagOf([]byte(keyPEM), "another-purpose") == tag {
		t.Error("another purpose gives the workspace-invitation tag of the same message")
	}
	if ephemeral := tagOf(nil, "workspace-invitation"); ephemeral == tag || tagOf(nil, "workspace-invitation") == ephemeral {
		t.Errorf("an ephemeral key gives the file's tag, or two ephemeral keys the same: ephemeral = %+v; tag = %+v", ephemeral, tag)
	}
}

// Without a file the key is ephemeral, and LoadKeys warns that links stop
// verifying at restart (M3 design 3.8).
func TestLoadKeysWithoutAFileWarns(t *testing.T) {
	var logs bytes.Buffer
	if _, err := identity.LoadKeys(nil, slog.New(slog.NewTextHandler(&logs, nil))); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(logs.String(), "access tokens and invitation links stop verifying at restart") {
		t.Errorf("logs: %s; want the ephemeral key's warning", logs.String())
	}
}

// The refresh tokens' MAC is identity's own: no other module is given its
// key, so none can make a refresh token's tag.
func TestKeysMACRefusesTheRefreshTokensPurpose(t *testing.T) {
	keys, err := identity.LoadKeys([]byte(keyPEM), slog.New(slog.DiscardHandler))
	if err != nil {
		t.Fatal(err)
	}
	if mac, err := keys.MAC("refresh-token"); err == nil || mac != nil {
		t.Errorf("MAC(refresh-token) = %v, %v; want an error", mac, err)
	}
}

// A purpose's sealer is the one derived for that purpose from the key
// loaded (M8 P2b spec §2.5): its key id is the signing package's known
// answer for the key of the file, the same for the same file, whose sealer
// opens what the first sealed, another for another key or purpose. The
// sealer and the MAC of a purpose take the same seed by derivations of
// their own: what the sealer seals opens under AES-256-GCM with the key of
// HKDF info "nerve webhook-secret aead v1" and not with the MAC's, "nerve
// webhook-secret mac v1", which is the key the MAC tags with.
func TestKeysSealerIsThePurposes(t *testing.T) {
	logger := slog.New(slog.DiscardHandler)
	sealerOf := func(pem []byte, purpose string) identity.Sealer {
		t.Helper()
		keys, err := identity.LoadKeys(pem, logger)
		if err != nil {
			t.Fatal(err)
		}
		sealer, err := keys.Sealer(purpose)
		if err != nil {
			t.Fatal(err)
		}
		return sealer
	}
	// id, the additional data, is the 16 bytes of invitationMessage's id.
	sealer, id := sealerOf([]byte(keyPEM), "webhook-secret"), invitationMessage[len("workspace-invitation"):]
	if keyID := sealer.KeyID(); hex.EncodeToString(keyID[:]) != "d51fccdc0ad695dfbfa547eb443b06c2" {
		t.Errorf("the webhook-secret key id = %x, want the known answer", keyID)
	}
	sealed := sealer.Seal([]byte("nrv_whs_secret"), id)
	again := sealerOf([]byte(keyPEM), "webhook-secret")
	if opened, err := again.Open(sealed, id); again.KeyID() != sealer.KeyID() || err != nil || string(opened) != "nrv_whs_secret" {
		t.Errorf("the same key file's sealer: key id %x, Open() = %q, %v; want %x and the secret", again.KeyID(), opened, err, sealer.KeyID())
	}
	if sealerOf([]byte(keyPEM), "another-purpose").KeyID() == sealer.KeyID() {
		t.Error("another purpose has the webhook-secret key id")
	}
	if ephemeral := sealerOf(nil, "webhook-secret"); ephemeral.KeyID() == sealer.KeyID() || sealerOf(nil, "webhook-secret").KeyID() == ephemeral.KeyID() {
		t.Error("an ephemeral key has the file's key id, or two ephemeral keys the same")
	}
	keys, err := identity.LoadKeys([]byte(keyPEM), logger)
	if err != nil {
		t.Fatal(err)
	}
	mac, err := keys.MAC("webhook-secret")
	if err != nil {
		t.Fatal(err)
	}
	tag := mac.Tag(id)
	for info, isSealers := range map[string]bool{"nerve webhook-secret aead v1": true, "nerve webhook-secret mac v1": false} {
		key, err := hkdf.Key(sha256.New, seedOf(t, keyPEM), nil, info, 32)
		if err != nil {
			t.Fatal(err)
		}
		block, err := aes.NewCipher(key)
		if err != nil {
			t.Fatal(err)
		}
		gcm, err := cipher.NewGCM(block)
		if err != nil {
			t.Fatal(err)
		}
		_, openErr := gcm.Open(nil, sealed[1:13], sealed[13:], id)
		h := hmac.New(sha256.New, key)
		h.Write(id)
		if tags := [16]byte(h.Sum(nil)[:16]) == tag; (openErr == nil) != isSealers || tags == isSealers {
			t.Errorf("under the key of %q: GCM opens the sealed value %t, the MAC's tag is its HMAC %t; want %t, %t", info, openErr == nil, tags, isSealers, !isSealers)
		}
	}
}

// Neither the keys nor a MAC or sealer of theirs shows a key when printed
// or logged: the signing key's seed, which begins its private key, the
// MAC's key and the sealer's AEAD key are in no output (outputsOf) of
// identity's Keys, MAC and Sealer, or of signing's Keys, MAC, Sealer and
// AccessTokens, each as a value and a pointer, alone and held in another
// value's field, exported and unexported, that value printed as a value
// and a pointer (M8 P2b spec §2.5, re-105 m11). A field of type any holds
// a value as a field of its type would: fmt looks through the interface to
// it, calls its methods only when the field is exported, and so does
// encoding/json. The one case left out is the one signing.Keys and
// signing.MAC name: a value of theirs, not a pointer, in an unexported
// field, which no code makes, printed under a verb without a pointer form
// (%s, %q, and %w's error, which prints it with %s); its other outputs are
// held to it too. signing.Sealer has no such case and is held to every
// output: it keeps no key bytes, and its AEAD is two pointers away. And
// each Format prints its type alone under every verb, for a value as for a
// pointer.
func TestKeysAndTheirMACsShowNoKey(t *testing.T) {
	keys, err := identity.LoadKeys([]byte(keyPEM), slog.New(slog.DiscardHandler))
	if err != nil {
		t.Fatal(err)
	}
	mac, err := keys.MAC("workspace-invitation")
	if err != nil {
		t.Fatal(err)
	}
	signingKeys, err := signing.ParseKeys([]byte(keyPEM))
	if err != nil {
		t.Fatal(err)
	}
	signingMAC, err := signingKeys.MAC("workspace-invitation")
	if err != nil {
		t.Fatal(err)
	}
	sealer, err := keys.Sealer("webhook-secret")
	if err != nil {
		t.Fatal(err)
	}
	signingSealer, err := signingKeys.Sealer("webhook-secret")
	if err != nil {
		t.Fatal(err)
	}
	tokens := signing.NewAccessTokens(signingKeys)
	seed := seedOf(t, keyPEM)
	macKey, err := hkdf.Key(sha256.New, seed, nil, "nerve workspace-invitation mac v1", 32)
	if err != nil {
		t.Fatal(err)
	}
	sealerKey, err := hkdf.Key(sha256.New, seed, nil, "nerve webhook-secret aead v1", 32)
	if err != nil {
		t.Fatal(err)
	}
	secrets := map[string][]byte{"the signing key's seed": seed, "the MAC's key": macKey, "the sealer's key": sealerKey}
	type exported struct{ Held any }
	type unexported struct{ held any }
	for name, value := range map[string]any{"identity.Keys": *keys, "*identity.Keys": keys, "signing.Keys": *signingKeys,
		"*signing.Keys": signingKeys, "signing.MAC": *signingMAC, "*signing.MAC": signingMAC,
		"signing.Sealer": *signingSealer, "*signing.Sealer": signingSealer} {
		want := strings.TrimPrefix(name, "*") + "(redacted)"
		for _, verb := range verbs {
			if got := fmt.Sprintf(verb, value); got != want {
				t.Errorf("%s, %s: %q, want %q", name, verb, got, want)
			}
		}
	}
	forms, residual := map[string]any{}, map[string]bool{}
	for name, value := range map[string]any{
		"identity.Keys": *keys, "*identity.Keys": keys, "identity.MAC": mac, "identity.Sealer": sealer,
		"signing.Keys": *signingKeys, "*signing.Keys": signingKeys, "signing.MAC": *signingMAC, "*signing.MAC": signingMAC,
		"signing.Sealer": *signingSealer, "*signing.Sealer": signingSealer,
		"signing.AccessTokens": *tokens, "*signing.AccessTokens": tokens,
	} {
		forms[name] = value
		forms[name+" in an exported field"] = exported{value}
		forms[name+" in an exported field, the holder by pointer"] = &exported{value}
		forms[name+" in an unexported field"] = unexported{value}
		forms[name+" in an unexported field, the holder by pointer"] = &unexported{value}
		if name == "signing.Keys" || name == "signing.MAC" {
			residual[name+" in an unexported field"] = true
			residual[name+" in an unexported field, the holder by pointer"] = true
		}
	}
	withoutAPointerForm := map[string]bool{"%s": true, "%q": true, "%w": true}
	for name, value := range forms {
		for how, out := range outputsOf(value) {
			if residual[name] && withoutAPointerForm[how] {
				continue
			}
			for secret, b := range secrets {
				if shows(out, b) {
					t.Errorf("%s, %s: %q shows %s", name, how, out, secret)
				}
			}
		}
	}
}

// verbs are the fmt verbs a value is printed with: every one a byte slice
// has a form of its own under.
var verbs = []string{"%v", "%+v", "%#v", "%s", "%q", "%x", "%X", "%d"}

// outputsOf is value as each of verbs prints it, as each log handler
// writes it, as encoding/json encodes it, and in an error that %w wraps
// (vet refuses %w of a value that is not an error).
func outputsOf(value any) map[string]string {
	outputs := map[string]string{}
	for _, verb := range verbs {
		outputs[verb] = fmt.Sprintf(verb, value)
	}
	for handler, newHandler := range map[string]func(io.Writer) slog.Handler{
		"the text log": func(w io.Writer) slog.Handler { return slog.NewTextHandler(w, nil) },
		"the JSON log": func(w io.Writer) slog.Handler { return slog.NewJSONHandler(w, nil) },
	} {
		var logs bytes.Buffer
		slog.New(newHandler(&logs)).Info("printed", "value", value)
		outputs[handler] = logs.String()
	}
	encoded, err := json.Marshal(value)
	outputs["encoding/json"] = fmt.Sprint(string(encoded), " ", err)
	outputs["%w"] = fmt.Errorf("wrapped: %w", fmt.Errorf("holding %s", value)).Error()
	return outputs
}

// shows finds a secret wherever fmt, a log handler or encoding/json writes
// it, also when it begins a longer slice: a value holding the seed, one
// holding the seed and a byte more, and one holding the seed in a byte
// array, as the MAC's key is held, which JSON writes as numbers, not in
// base64, show it in every output.
func TestShowsFindsASecretInEveryOutput(t *testing.T) {
	seed := seedOf(t, keyPEM)
	for name, value := range map[string]any{
		"the seed":              struct{ Key []byte }{seed},
		"the seed and one more": struct{ Key []byte }{append(bytes.Clone(seed), 0xff)},
		"the seed in an array":  struct{ Key [32]byte }{[32]byte(seed)},
	} {
		for how, out := range outputsOf(value) {
			if !shows(out, seed) {
				t.Errorf("%s, %s: shows(%q) = false", name, how, out)
			}
		}
	}
}

// seedOf is the seed of the Ed25519 key of the PKCS#8 PEM keyPEM.
func seedOf(t *testing.T, keyPEM string) []byte {
	t.Helper()
	block, _ := pem.Decode([]byte(keyPEM))
	key, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		t.Fatal(err)
	}
	return key.(ed25519.PrivateKey).Seed()
}

// shows reports whether out holds b the way fmt, a log handler or
// encoding/json writes bytes, alone, in a field, or at the start of a
// longer slice or array: as they are, in hex (%x, %X), as numbers between
// spaces (%v, %d) or between commas (JSON, for a byte array), as Go syntax
// (%#v), quoted (%q) or in base64 (JSON, for a byte slice), whose whole
// groups of three bytes are the same whatever follows them.
func shows(out string, b []byte) bool {
	for _, r := range []string{
		string(b),
		hex.EncodeToString(b),
		strings.ToUpper(hex.EncodeToString(b)),
		strings.Trim(fmt.Sprintf("%d", b), "[]"),
		strings.ReplaceAll(strings.Trim(fmt.Sprintf("%d", b), "[]"), " ", ","),
		strings.TrimSuffix(strings.TrimPrefix(fmt.Sprintf("%#v", b), "[]byte"), "}"),
		strings.Trim(fmt.Sprintf("%q", b), `"`),
		base64.StdEncoding.EncodeToString(b[:len(b)/3*3]),
	} {
		if strings.Contains(out, r) {
			return true
		}
	}
	return false
}
