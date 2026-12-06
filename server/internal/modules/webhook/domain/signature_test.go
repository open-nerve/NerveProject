package domain_test

import (
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
)

// The test vector (M8 design 3.4, M8 P2c spec §2.5), which the contract, the README and e2e give too: the secret
// whose 32 bytes are 0 to 31, at 2026-01-01T00:00:00Z, over the test delivery's body. Its v1 was computed apart
// from this code, with Python's hmac and hashlib (the ledger's t5-vector).
const (
	vectorSecret    = "nrv_whs_AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8"
	vectorSignature = "t=1767225600,v1=4cd58b56a5ccfcaba0c30b715649c881283e6f4f09fb62571889df81b6b5ed09"
)

// The signature is t=<unix seconds>,v1=<lower-case hex HMAC-SHA256>, keyed with the whole secret's ASCII bytes,
// its prefix too, over "<t>.<body>" (M8 design 3.4): the test vector, from the secret's bytes as the module
// makes it.
func TestSignMatchesTheTestVector(t *testing.T) {
	var secret domain.Secret
	for i := range secret {
		secret[i] = byte(i)
	}
	if secret.String() != vectorSecret {
		t.Fatalf("the secret of bytes 0 to 31 = %s, want %s", secret.String(), vectorSecret)
	}
	if got := domain.Sign(secret.String(), time.Unix(1767225600, 0), []byte(vectorBody)); got != vectorSignature {
		t.Errorf("Sign(the test vector) = %s, want %s", got, vectorSignature)
	}
}

// The signature's t is the moment's unix seconds whatever its location, and each attempt, signing again at its
// own moment, signs anew (M8 design 3.4): another second, another v1.
func TestSignSignsTheMomentInUnixSeconds(t *testing.T) {
	moment := time.Date(2026, 1, 1, 8, 0, 0, 999_999_999, time.FixedZone("CST", 8*3600))
	if got := domain.Sign(vectorSecret, moment, []byte(vectorBody)); got != vectorSignature {
		t.Errorf("Sign(the vector's moment in another zone, its fraction) = %s, want %s", got, vectorSignature)
	}
	later := domain.Sign(vectorSecret, moment.Add(time.Second), []byte(vectorBody))
	if later[:13] != "t=1767225601," || later[13:] == vectorSignature[13:] {
		t.Errorf("Sign(a second later) = %s, want t=1767225601 and another v1", later)
	}
}
