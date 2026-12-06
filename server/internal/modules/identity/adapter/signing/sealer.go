package signing

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
)

// A sealed value is sealedVersion, a nonceSize-byte random nonce and GCM's
// output, the ciphertext and a tagSize-byte tag (M8 P2b spec §2.5, R7).
// The shortest, of an empty plaintext, is sealedMinLength bytes, the least
// the webhooks table's CHECK on secret_ciphertext allows (re-105 I4 ⑤).
const (
	sealedVersion   = 0x01
	nonceSize       = 12
	tagSize         = 16
	sealedMinLength = 1 + nonceSize + tagSize
)

// errNotOpened is Open's one answer for a value it does not open: shorter
// than sealedMinLength, of another version, or failing GCM's
// authentication, under another key, purpose or additional data, or
// altered. A fixed text that tells none of them apart and quotes nothing.
var errNotOpened = errors.New("the sealed value does not open")

// Sealer seals values of one purpose with AES-256-GCM under
// K = HKDF-SHA256(the signing key's seed, info "nerve <purpose> aead v1"),
// the derivation of the MACs' keys with an info of its own (mac.go): a key
// derived for one purpose is no other purpose's, no MAC's and not the
// signing key. Each seal draws a fresh random 12-byte nonce, and the
// additional data, a webhook's id for the webhook secrets (M8 design 3.4),
// is bound to the value: it opens under no other. KeyID is the
// fingerprint of K, which a row stores beside its sealed value. Through
// identity.Keys it is the webhook module's Sealer.
//
// The Sealer leaves this package, yet no fmt verb, log handler or
// encoding/json shows its key, nor has it the case Keys and MAC leave out:
// Format prints the type alone, K's bytes are not kept, and the AEAD built
// from them is two pointers away, so a Sealer value even in another value's
// unexported field, under a verb without a pointer form, shows what the
// first pointer points to as %v prints it: an address and the key id.
type Sealer struct {
	state *sealerState
}

// sealerState is a Sealer's AEAD and key id, behind the Sealer's pointer.
type sealerState struct {
	aead  cipher.AEAD
	keyID [16]byte
}

// Sealer returns the Sealer of purpose, its key derived from the signing
// key's seed.
func (k *Keys) Sealer(purpose string) (*Sealer, error) {
	key, err := hkdf.Key(sha256.New, k.private.Seed(), nil, "nerve "+purpose+" aead v1", 32)
	if err != nil {
		return nil, fmt.Errorf("derive the %s sealing key: %w", purpose, err)
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, fmt.Errorf("the %s sealing cipher: %w", purpose, err)
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, fmt.Errorf("the %s sealing cipher: %w", purpose, err)
	}
	id := sha256.Sum256(append([]byte("nerve "+purpose+" aead key id v1\x00"), key...))
	return &Sealer{state: &sealerState{aead: aead, keyID: [16]byte(id[:16])}}, nil
}

// Format prints the Sealer as its type alone, whatever the verb, for a
// Sealer and a *Sealer.
func (Sealer) Format(f fmt.State, _ rune) {
	_, _ = io.WriteString(f, "signing.Sealer(redacted)")
}

// Seal returns plaintext sealed with additionalData: sealedVersion, a
// fresh random nonce and GCM's output.
func (s *Sealer) Seal(plaintext, additionalData []byte) []byte {
	var nonce [nonceSize]byte
	_, _ = rand.Read(nonce[:]) // never fails since Go 1.24
	sealed := make([]byte, 0, sealedMinLength+len(plaintext))
	sealed = append(append(sealed, sealedVersion), nonce[:]...)
	return s.state.aead.Seal(sealed, nonce[:], plaintext, additionalData)
}

// Open returns the plaintext of sealed, which Seal sealed with
// additionalData under the same key, or errNotOpened. The version byte is
// checked here, not bound as additional data: a version 2 binds it or
// takes another info (spec R7).
func (s *Sealer) Open(sealed, additionalData []byte) ([]byte, error) {
	if len(sealed) < sealedMinLength || sealed[0] != sealedVersion {
		return nil, errNotOpened
	}
	plaintext, err := s.state.aead.Open(nil, sealed[1:1+nonceSize], sealed[1+nonceSize:], additionalData)
	if err != nil {
		return nil, errNotOpened
	}
	return plaintext, nil
}

// KeyID is the first 16 bytes of SHA-256 of "nerve <purpose> aead key id
// v1", a zero byte and the key: a one-way fingerprint that tells whether a
// value was sealed under this key, without showing it.
func (s *Sealer) KeyID() [16]byte {
	return s.state.keyID
}
