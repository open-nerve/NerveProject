package signing

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ed25519"
	"crypto/hkdf"
	"crypto/sha256"
	"crypto/x509"
	"encoding/hex"
	"encoding/pem"
	"errors"
	"fmt"
	"testing"
	"uuid"
)

// testSealer is keys' Sealer of purpose.
func testSealer(t *testing.T, keys *Keys, purpose string) *Sealer {
	t.Helper()
	s, err := keys.Sealer(purpose)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

// The additional data of these tests are two webhooks' ids, and the
// plaintext the shape of a webhook secret, "nrv_whs_" and 43 base64url
// characters (M8 design 3.4): what the webhook module seals (M8 P2b spec
// §2.8).
var (
	webhookA = uuid.MustParse("0199a2b4-0000-7000-8000-00000000000a")
	webhookB = uuid.MustParse("0199a2b4-0000-7000-8000-00000000000b")
	secretA  = []byte("nrv_whs_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")
	secretB  = []byte("nrv_whs_BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB")
)

// A value sealed opens to itself, under the same additional data, with the
// sealer and with another sealer of the same key and purpose, as after a
// restart with the same key file. It is the version byte 0x01, a 12-byte
// nonce and GCM's output, the plaintext's length and a 16-byte tag: 29
// bytes more than the plaintext, so the shortest, of nothing, is 29 bytes,
// the least T7's CHECK on webhooks.secret_ciphertext allows (M8 P2b spec
// §2.5, re-105 I4 ⑤).
func TestSealerOpensWhatItSeals(t *testing.T) {
	s := testSealer(t, testKeys(t), "webhook-secret")
	again := testSealer(t, testKeys(t), "webhook-secret")
	for name, plaintext := range map[string][]byte{
		"nothing": {}, "a byte": {0}, "a webhook secret": secretA, "4 KiB": bytes.Repeat([]byte{0xa5}, 4096),
	} {
		sealed := s.Seal(plaintext, webhookA[:])
		if len(sealed) != 29+len(plaintext) || sealed[0] != 0x01 {
			t.Errorf("%s: sealed is %d bytes beginning %#x; want %d, beginning 0x01", name, len(sealed), sealed[:1], 29+len(plaintext))
		}
		for by, sealer := range map[string]*Sealer{"the sealer": s, "another of the key and purpose": again} {
			if opened, err := sealer.Open(sealed, webhookA[:]); err != nil || !bytes.Equal(opened, plaintext) {
				t.Errorf("%s, opened by %s: %x, %v; want the plaintext", name, by, opened, err)
			}
		}
	}
}

// The additional data is bound: a value opens under no other, so two
// webhooks' ciphertexts swapped open for neither (M8 design 3.4).
func TestSealerBindsTheAdditionalData(t *testing.T) {
	s := testSealer(t, testKeys(t), "webhook-secret")
	sealedA, sealedB := s.Seal(secretA, webhookA[:]), s.Seal(secretB, webhookB[:])
	flipped := webhookA
	flipped[15] ^= 1
	for name, tt := range map[string]struct{ sealed, aad []byte }{
		"A's under B's id":             {sealedA, webhookB[:]},
		"B's under A's id":             {sealedB, webhookA[:]},
		"A's under none":               {sealedA, nil},
		"A's under A's, a bit flipped": {sealedA, flipped[:]},
		"A's under A's but its last":   {sealedA, webhookA[:15]},
		"A's under A's and a byte":     {sealedA, append(bytes.Clone(webhookA[:]), 0)},
	} {
		if opened, err := s.Open(tt.sealed, tt.aad); err == nil {
			t.Errorf("Open(%s) = %q; want an error", name, opened)
		}
	}
}

// Open refuses a value altered anywhere, in its version, nonce, ciphertext
// or tag, of another version, cut short or lengthened, and with one error
// whatever the reason, which says nothing of it (M8 P2b spec §2.5).
func TestSealerOpenRefusesAnAlteredValue(t *testing.T) {
	s := testSealer(t, testKeys(t), "webhook-secret")
	sealed := s.Seal(secretA, webhookA[:])
	refuses := func(t *testing.T, what string, altered []byte) {
		t.Helper()
		opened, err := s.Open(altered, webhookA[:])
		if err == nil || opened != nil {
			t.Errorf("Open(%s) = %q, %v; want an error and nothing", what, opened, err)
			return
		}
		if !errors.Is(err, errNotOpened) || err.Error() != errNotOpened.Error() {
			t.Errorf("Open(%s) = %v; want errNotOpened alone, whatever the reason", what, err)
		}
	}
	for region, span := range map[string][2]int{
		"version": {0, 1}, "nonce": {1, 13}, "ciphertext": {13, len(sealed) - 16}, "tag": {len(sealed) - 16, len(sealed)},
	} {
		t.Run(region, func(t *testing.T) {
			for i := span[0]; i < span[1]; i++ {
				for _, bit := range []byte{0x01, 0x80} {
					altered := bytes.Clone(sealed)
					altered[i] ^= bit
					refuses(t, fmt.Sprintf("byte %d xor %#x", i, bit), altered)
				}
			}
		})
	}
	t.Run("another version", func(t *testing.T) {
		for _, version := range []byte{0x00, 0x02, 0xff} {
			altered := bytes.Clone(sealed)
			altered[0] = version
			refuses(t, fmt.Sprintf("version %#x", version), altered)
		}
	})
	t.Run("cut short", func(t *testing.T) {
		for n := range len(sealed) {
			refuses(t, fmt.Sprintf("the first %d bytes", n), bytes.Clone(sealed[:n]))
		}
		refuses(t, "nil", nil)
	})
	t.Run("lengthened", func(t *testing.T) {
		refuses(t, "a byte more", append(bytes.Clone(sealed), 0))
	})
}

// Each seal draws a fresh random nonce: a thousand seals of one plaintext
// under one id are a thousand values, none with a nonce of zeros, none
// reusing a nonce. A nonce used twice under one GCM key gives the key's
// authentication away.
func TestSealerNoncesAreFresh(t *testing.T) {
	s := testSealer(t, testKeys(t), "webhook-secret")
	if bytes.Equal(s.Seal(secretA, webhookA[:]), s.Seal(secretA, webhookA[:])) {
		t.Error("two seals of the same plaintext under the same id are the same")
	}
	seen := map[[12]byte]bool{}
	for range 1000 {
		nonce := [12]byte(s.Seal(secretA, webhookA[:])[1:13])
		if nonce == ([12]byte{}) || seen[nonce] {
			t.Fatalf("nonce %x is zeros or used before", nonce)
		}
		seen[nonce] = true
	}
}

// A sealer's key is its purpose's and its signing key's: a sealer of
// another purpose or another signing key opens nothing the first sealed,
// and has another key id; another sealer of the same key and purpose has
// the same.
func TestSealerKeysAreThePurposesAndTheSigningKeys(t *testing.T) {
	keys := testKeys(t)
	s := testSealer(t, keys, "webhook-secret")
	sealed := s.Seal(secretA, webhookA[:])
	if testSealer(t, keys, "webhook-secret").KeyID() != s.KeyID() {
		t.Error("two sealers of the same key and purpose have other key ids")
	}
	for name, other := range map[string]*Sealer{
		"another purpose":     testSealer(t, keys, "another-purpose"),
		"another signing key": testSealer(t, EphemeralKeys(), "webhook-secret"),
	} {
		if opened, err := other.Open(sealed, webhookA[:]); err == nil {
			t.Errorf("a sealer of %s opens the value: %q", name, opened)
		}
		if opened, err := s.Open(other.Seal(secretA, webhookA[:]), webhookA[:]); err == nil {
			t.Errorf("the sealer opens a value a sealer of %s sealed: %q", name, opened)
		}
		if other.KeyID() == s.KeyID() {
			t.Errorf("a sealer of %s has the key id %x", name, s.KeyID())
		}
	}
}

// The key id of testKeyPEM's webhook-secret sealer, SHA-256 of "nerve
// webhook-secret aead key id v1", a zero byte and the key HKDF-SHA256
// derives from the seed with info "nerve webhook-secret aead v1", its first
// 16 bytes: the answer was computed from RFC 5869 by hand with Python's
// standard library, not by this package (as TestMACKnownAnswers).
func TestSealerKeyIDKnownAnswer(t *testing.T) {
	if id := testSealer(t, testKeys(t), "webhook-secret").KeyID(); hex.EncodeToString(id[:]) != "d51fccdc0ad695dfbfa547eb443b06c2" {
		t.Errorf("the webhook-secret key id = %x, want the known answer", id)
	}
}

// The format, checked apart from this package's code with the standard
// library's HKDF, AES and GCM (M8 P2b spec §2.5): the key is HKDF-SHA256 of
// the seed with info "nerve <purpose> aead v1"; a sealed value is 0x01, the
// nonce and AES-256-GCM's output under the additional data, which that GCM
// opens; what it seals under a nonce of its own, after 0x01, Open opens;
// and the key id is SHA-256 of "nerve <purpose> aead key id v1", a zero
// byte and the key, its first 16 bytes.
func TestSealerIsAESGCMUnderItsHKDFKey(t *testing.T) {
	key, err := hkdf.Key(sha256.New, testSeed(t), nil, "nerve webhook-secret aead v1", 32)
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
	s := testSealer(t, testKeys(t), "webhook-secret")

	sealed := s.Seal(secretA, webhookA[:])
	if opened, err := gcm.Open(nil, sealed[1:13], sealed[13:], webhookA[:]); sealed[0] != 0x01 || err != nil || !bytes.Equal(opened, secretA) {
		t.Errorf("the standard library's GCM opens %x as %q, %v; want version 0x01 and the plaintext", sealed, opened, err)
	}
	nonce := bytes.Repeat([]byte{0x5a}, 12)
	mine := append(append([]byte{0x01}, nonce...), gcm.Seal(nil, nonce, secretB, webhookB[:])...)
	if opened, err := s.Open(mine, webhookB[:]); err != nil || !bytes.Equal(opened, secretB) {
		t.Errorf("Open of the standard library's GCM output = %q, %v; want the plaintext", opened, err)
	}
	id := sha256.Sum256(append([]byte("nerve webhook-secret aead key id v1\x00"), key...))
	if s.KeyID() != [16]byte(id[:16]) {
		t.Errorf("KeyID() = %x, want %x", s.KeyID(), id[:16])
	}
}

// testSeed is the seed of testKeyPEM's key, read with the standard library
// alone.
func testSeed(t *testing.T) []byte {
	t.Helper()
	block, _ := pem.Decode([]byte(testKeyPEM))
	key, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		t.Fatal(err)
	}
	return key.(ed25519.PrivateKey).Seed()
}
