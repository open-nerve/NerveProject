package domain

import "encoding/base64"

// SecretPrefix starts every webhook's secret (M8 design 3.4), as nrv_pat_
// starts a personal access token, for secret scanners.
const SecretPrefix = "nrv_whs_" //nolint:gosec // what every secret starts with, not a secret

// Secret is the random part of a webhook's secret: 32 bytes, which the use
// case draws from crypto/rand (M8 P2b spec §2.6). The module stores only
// String sealed; it is shown once, in the answer to a creation or a new
// secret, and P2c signs a delivery with String's bytes (M8 design 3.4).
type Secret [32]byte

// String is the secret as the admin copies it: the prefix and the 32 bytes
// in unpadded base64url, 51 characters.
func (s Secret) String() string {
	return SecretPrefix + base64.RawURLEncoding.EncodeToString(s[:])
}
