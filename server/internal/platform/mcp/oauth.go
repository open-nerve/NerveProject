package mcp

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"net/url"
	"unicode/utf8"
)

// ParseForm decodes one source (raw query OR form body). Never merge the two.
// Reject ambiguous parameters after percent decoding. Errors contain no input.
func ParseForm(raw string) (url.Values, error) {
	v, err := url.ParseQuery(raw)
	if err != nil || !singletons(v) {
		return nil, errors.New("invalid_request")
	}
	return v, nil
}

func singletons(v url.Values) bool {
	for key, values := range v {
		if key == "" || len(values) != 1 || !utf8.ValidString(key) || !utf8.ValidString(values[0]) {
			return false
		}
	}
	return true
}

// SupportedAuthMethod checks the advertised method name only. The caller
// must authenticate the client using its one registered method.
func SupportedAuthMethod(method string) bool {
	return method == "none" || method == "client_secret_basic"
}

// Binding must come from verified client registration, issuer configuration
// and, at exchange, the stored authorization code. It never comes from the
// incoming form itself. Native loopback exceptions are resolved at registration.
type Binding struct {
	ClientID, RedirectURI, Resource string
}

func (b Binding) matches(q url.Values) bool {
	return b.ClientID != "" && b.RedirectURI != "" && b.Resource != "" && singletons(q) && q.Get("client_id") == b.ClientID && q.Get("resource") == b.Resource
}

// ValidAuthorization checks code flow parameters and canonical unpadded S256.
// Scopes, client eligibility, user consent and CSRF are separate decisions.
func (b Binding) ValidAuthorization(q url.Values) bool {
	if !b.matches(q) || q.Get("redirect_uri") != b.RedirectURI || q.Get("response_type") != "code" || q.Get("code_challenge_method") != "S256" || q.Has("code_verifier") {
		return false
	}
	challenge := q.Get("code_challenge")
	if len(challenge) != base64.RawURLEncoding.EncodedLen(sha256.Size) {
		return false
	}
	raw, err := base64.RawURLEncoding.Strict().DecodeString(challenge)
	return err == nil && len(raw) == sha256.Size
}

// ValidExchange checks the public form fields after resolving the client.
// For Basic authentication, reject conflicting identification before supplying
// the authenticated ID. The caller owns atomic code consumption and expiry.
func (b Binding) ValidExchange(q url.Values, challenge string) bool {
	if !b.matches(q) || q.Get("grant_type") != "authorization_code" || q.Get("code") == "" || q.Has("redirect_uri") && q.Get("redirect_uri") != b.RedirectURI {
		return false
	}
	verifier := q.Get("code_verifier")
	if !ValidVerifier(verifier) {
		return false
	}
	digest := sha256.Sum256([]byte(verifier))
	expected := base64.RawURLEncoding.EncodeToString(digest[:])
	return subtle.ConstantTimeCompare([]byte(expected), []byte(challenge)) == 1
}

// ValidVerifier enforces RFC 7636 section 4.1's unreserved ASCII alphabet.
func ValidVerifier(s string) bool {
	if len(s) < 43 || len(s) > 128 {
		return false
	}
	for _, c := range s {
		switch {
		case c >= 'a' && c <= 'z', c >= 'A' && c <= 'Z', c >= '0' && c <= '9', c == '.', c == '_', c == '~', c == '-':
		default:
			return false
		}
	}
	return true
}
