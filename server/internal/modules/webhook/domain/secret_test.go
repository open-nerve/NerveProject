package domain_test

import (
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
)

// A webhook's secret is nrv_whs_ and its 32 bytes in unpadded base64url, 51 characters (M8 design
// 3.4, M8 P2b spec §2.6), pinned by known answers: the bytes 0 to 31, and the two characters base64url
// has that base64 has not.
func TestSecretIsItsPrefixAndItsBytesInBase64URL(t *testing.T) {
	var counting, high domain.Secret
	for i := range counting {
		counting[i] = byte(i)
		high[i] = 0xff
	}
	high[0] = 0xfb
	for _, tt := range []struct {
		secret domain.Secret
		want   string
	}{
		{counting, "nrv_whs_AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8"},
		{high, "nrv_whs_-_________________________________________8"},
	} {
		if got := tt.secret.String(); got != tt.want {
			t.Errorf("String() = %q; want %q", got, tt.want)
		}
	}
	if domain.SecretPrefix != "nrv_whs_" {
		t.Errorf("SecretPrefix = %q; want nrv_whs_", domain.SecretPrefix)
	}
}

// Every secret is the prefix and 43 characters of the base64url alphabet, without padding.
func TestEverySecretHasTheSameShape(t *testing.T) {
	const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
	for _, fill := range []byte{0x00, 0x3e, 0x7f, 0xa5, 0xff} {
		var s domain.Secret
		for i := range s {
			s[i] = fill + byte(i)
		}
		got := s.String()
		rest, ok := strings.CutPrefix(got, domain.SecretPrefix)
		if !ok || len(got) != 51 || len(rest) != 43 || strings.Trim(rest, alphabet) != "" {
			t.Errorf("String() = %q; want nrv_whs_ and 43 characters of base64url, 51 in all", got)
		}
	}
}
