package identity

import (
	"errors"
	"fmt"
	"io"
	"log/slog"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/signing"
)

// Keys are the instance's signing key, loaded once, before any module is
// built (M3 design 6.6 step 1). They never give the key out: identity.New
// signs the access tokens and tags the refresh tokens with it, MAC gives
// another module a MAC of its own purpose, and Sealer a sealer of its own
// purpose (M8 design 6.3). Nor does printing or logging them, by any fmt
// verb, log handler or encoding/json, as Keys or *Keys, alone or in any
// field of another value: Format prints the type alone, and where fmt
// calls no method, through an unexported field, it finds the signing keys
// behind a pointer and their private key behind another, and shows the
// public key and addresses at most (signing.Keys).
type Keys struct {
	signing *signing.Keys
}

// Format prints the keys as their type alone, whatever the verb, for Keys
// and *Keys.
func (Keys) Format(f fmt.State, _ rune) {
	_, _ = io.WriteString(f, "identity.Keys(redacted)")
}

// LoadKeys loads the signing key from pemData, the content of
// auth.jwt.private_key_file. nil is no file: the key is then ephemeral, for
// dev and test only (M2 design 3.7), and logger warns. A key that cannot be
// parsed is an error that never quotes the key.
func LoadKeys(pemData []byte, logger *slog.Logger) (*Keys, error) {
	if pemData == nil {
		logger.Warn("auth.jwt.private_key_file is not set: signing with an ephemeral key; " +
			"access tokens and invitation links stop verifying at restart (dev and test only)")
		return &Keys{signing: signing.EphemeralKeys()}, nil
	}
	keys, err := signing.ParseKeys(pemData)
	if err != nil {
		return nil, fmt.Errorf("auth.jwt.private_key_file: %w", err)
	}
	return &Keys{signing: keys}, nil
}

// MAC authenticates the messages of one purpose: Tag gives the first 16
// bytes of HMAC-SHA256 under the purpose's key, and Verify compares a tag
// in constant time.
type MAC interface {
	Tag(message []byte) [16]byte
	Verify(message []byte, tag [16]byte) bool
}

// MAC returns the MAC of purpose, whose key is derived from the signing key
// for that purpose alone, with HKDF info "nerve <purpose> mac v1" (M3
// design 3.8, 11.1): a tag of one purpose verifies for no other. purpose
// names another module's use, e.g. "workspace-invitation"; the refresh
// tokens' purpose is identity's own and no other module's.
func (k *Keys) MAC(purpose string) (MAC, error) {
	if purpose == signing.PurposeRefreshToken {
		return nil, errors.New("the refresh-token MAC is identity's own")
	}
	m, err := k.signing.MAC(purpose)
	if err != nil {
		return nil, err
	}
	return m, nil
}

// Sealer seals values of one purpose and opens them: Seal gives plaintext
// sealed with AES-256-GCM and bound to additionalData; Open gives it back
// under the same key and additional data only; KeyID is the fingerprint of
// the sealing key, which tells whether a value was sealed under it (M8
// design 3.4, M8 P2b spec §2.5, R7).
type Sealer interface {
	Seal(plaintext, additionalData []byte) []byte
	Open(sealed, additionalData []byte) ([]byte, error)
	KeyID() [16]byte
}

// Sealer returns the Sealer of purpose, whose key is derived from the
// signing key for that purpose alone, with HKDF info "nerve <purpose> aead
// v1": a value sealed for one purpose opens for no other. It never gives
// the key's bytes out (M8 design 6.3). purpose names another module's use,
// e.g. "webhook-secret".
func (k *Keys) Sealer(purpose string) (Sealer, error) {
	s, err := k.signing.Sealer(purpose)
	if err != nil {
		return nil, err
	}
	return s, nil
}
