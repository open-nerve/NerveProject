// Package idna is the webhook module's host name conversion (M8 P2b spec
// §2.6, R4): a host name, Unicode or ASCII, to the lower-case ASCII a
// webhook's URL stores, its Unicode labels in punycode, by the rules of
// golang.org/x/net/idna's Lookup profile, which net/http converts a
// Unicode host by when it dials. The stored name is then the one Admit
// checks and P2c dials. The domain and the app import only the standard
// library, so the conversion is this adapter, behind the app's HostNames
// port.
package idna

import (
	"errors"
	"strings"

	netidna "golang.org/x/net/idna"
)

// The lengths of a DNS name (RFC 1035 2.3.4), which the Lookup profile does
// not check: of a label, and of a name without its trailing dot.
const (
	maxLabel = 63
	maxName  = 253
)

// errLength refuses a name with an empty label, a label longer than
// maxLabel or more than maxName bytes in all.
var errLength = errors.New("idna: an empty or too long label, or too long a name")

// ASCII is host's ASCII form, lower case, or why it has none: the Lookup
// profile's refusals (letters, digits and hyphens only, the hyphen and
// joiner rules, valid punycode), an empty label or the DNS lengths. A
// trailing dot stays.
func ASCII(host string) (string, error) {
	ascii, err := netidna.Lookup.ToASCII(host)
	if err != nil {
		return "", err
	}
	name := strings.TrimSuffix(ascii, ".")
	if len(name) > maxName {
		return "", errLength
	}
	for label := range strings.SplitSeq(name, ".") {
		if label == "" || len(label) > maxLabel {
			return "", errLength
		}
	}
	return ascii, nil
}
