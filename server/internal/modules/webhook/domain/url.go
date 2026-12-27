package domain

import (
	"net/netip"
	"net/url"
	"strconv"
	"strings"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// maxURLBytes is the longest URL a webhook stores, in bytes of its
// normalized form, all ASCII (M8 design 3.5, M8 P2b spec R4).
const maxURLBytes = 1024

// maxRawHostBytes bounds a host name as given, before asciiHost converts
// it: punycode costs a label its distinct code points times their count;
// IDNA itself refuses a label of more than 256 code points, but takes as
// many labels as the name has, and nothing else bounds those before the
// conversion. It bounds that cost, not what is valid: a valid DNS name is
// at most 253 ASCII bytes after IDNA, but IDNA composes a decomposed
// spelling (a letter and its marks, Hangul jamo) into single code points,
// so a valid host can be longer as given. Real names reach this bound very
// rarely (one near DNS's limit stays near 700 bytes; past 1024 takes almost
// one repeated character), and one that does answers url_not_allowed (the
// limited re-review of M8 P2b, Minor 1). It is outbound's maxHostBytes
// (platform/outbound/client.go), the same number for the same reason (M8
// P2c spec R1).
const maxRawHostBytes = 1024

// defaultPorts are the ports a URL of each scheme names by naming none.
var defaultPorts = map[string]string{"http": "80", "https": "443"}

// NormalizeURL is raw as a webhook stores it, or why it cannot (M8 design
// 3.5, M8 P2b spec §2.6, R4): the form its uniqueness compares, Admit
// checks and P2c dials. Surrounding white space trimmed; an http or https
// URL, its scheme lower case; no credentials, no fragment, not even an
// empty one; a host name in the lower-case ASCII asciiHost gives it (IDNA,
// punycode for its Unicode labels) and no number at its end, an IPv6 literal in its canonical form
// and in brackets, an IPv4 literal as it is, never a zone; a port of 1 to
// 65535 as a plain number, none for the scheme's default; the path and the
// query byte for byte, never decoded, re-cased or sorted. A host's
// trailing dot, an empty path or /, and a trailing ? stay as given: they
// evade no address rule, which judges the resolved addresses, and only let
// two webhooks post to one receiver. The path and the query hold only what
// RFC 3986 lets them hold as they are, and well-formed percent escapes
// (isURIPathAndQuery), so the stored URL is ASCII and is what P2c sends:
// net/http writes the query into the request line as it is and re-encodes
// the path. Anything else there, a space, a raw non-ASCII character, a
// control character, invalid UTF-8 or a stray %, is refused: the caller
// percent-encodes it. A missing URL, or one longer than maxURLBytes once
// normalized, is a validation_failed on url, required or too_long; any
// other refusal is ErrURLNotAllowed.
func NormalizeURL(raw string, asciiHost func(string) (string, error)) (string, error) {
	value := strings.TrimSpace(raw)
	if value == "" {
		return "", shared.Invalid(shared.FieldError{Field: "url", Code: shared.FieldRequired, Message: "is required"})
	}
	// url.Parse drops an empty fragment; the raw text shows it.
	if strings.Contains(value, "#") {
		return "", ErrURLNotAllowed
	}
	u, err := url.Parse(value)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil {
		return "", ErrURLNotAllowed
	}
	host, ok := normalHost(u.Hostname(), asciiHost)
	if !ok {
		return "", ErrURLNotAllowed
	}
	port, ok := normalPort(u)
	if !ok {
		return "", ErrURLNotAllowed
	}
	// A host means value is the scheme, "://", the authority, then the
	// path and the query, the authority ending where url.Parse ends it.
	_, rest, _ := strings.Cut(value, "://")
	given := pathAndQuery(rest)
	if !isURIPathAndQuery(given) {
		return "", ErrURLNotAllowed
	}
	normalized := u.Scheme + "://" + host + port + given
	if len(normalized) > maxURLBytes {
		return "", shared.Invalid(shared.FieldError{Field: "url", Code: shared.FieldTooLong, Message: "must be at most 1024 bytes"})
	}
	return normalized, nil
}

// normalHost is the host name or IP literal name as stored, and whether
// it is one. An IP literal never goes through asciiHost; url.Parse takes
// an IPv6 one only in brackets and an IPv4 one only out of them. An opaque
// URL has no host. A name longer than maxRawHostBytes never goes through
// asciiHost either: it is refused, as the adapter refuses a name too long
// for DNS.
func normalHost(name string, asciiHost func(string) (string, error)) (string, bool) {
	if ip, err := netip.ParseAddr(name); err == nil {
		switch {
		case ip.Zone() != "":
			return "", false
		case ip.Is6():
			return "[" + ip.String() + "]", true
		}
		return ip.String(), true
	}
	if len(name) > maxRawHostBytes {
		return "", false
	}
	ascii, err := asciiHost(name)
	if err != nil {
		return "", false
	}
	ascii = strings.ToLower(ascii)
	// Full-width digits and stops come out as those of an IPv4 literal.
	if ip, err := netip.ParseAddr(ascii); err == nil && ip.Is4() {
		return ascii, true
	}
	return ascii, isHostName(ascii) && !endsInNumber(ascii)
}

// endsInNumber tells whether the last label of the host name s, a trailing dot
// aside, is a number, decimal or hexadecimal. No domain's is: the browsers read
// such a host as an IPv4 address, one written in octal or in fewer than four
// numbers too (0177.0.0.1, 127.1, 2130706433), each system's resolver by rules
// of its own, and none of them the one that netip.ParseAddr takes.
func endsInNumber(s string) bool {
	s = strings.TrimSuffix(s, ".")
	last := s[strings.LastIndexByte(s, '.')+1:]
	if hex, ok := strings.CutPrefix(last, "0x"); ok {
		return strings.Trim(hex, "0123456789abcdef") == ""
	}
	return last != "" && strings.Trim(last, "0123456789") == ""
}

// isHostName tells whether s is a host name as the IDNA adapter answers
// one: letters, digits, hyphens and dots, and not empty. Nothing else can
// join the stored URL, whose authority would then read otherwise.
func isHostName(s string) bool {
	return s != "" && strings.Trim(s, "abcdefghijklmnopqrstuvwxyz0123456789-.") == ""
}

// normalPort is u's port as stored, ":" and a plain number or nothing for
// the scheme's default, and whether it is a port: 1 to 65535, not empty.
func normalPort(u *url.URL) (string, bool) {
	port := u.Port()
	if port == "" {
		return "", !strings.HasSuffix(u.Host, ":")
	}
	n, err := strconv.ParseUint(port, 10, 16)
	if err != nil || n == 0 {
		return "", false
	}
	number := strconv.FormatUint(n, 10)
	if number == defaultPorts[u.Scheme] {
		return "", true
	}
	return ":" + number, true
}

// pathAndQuery is what follows the authority in rest, the text after
// "scheme://": from the first / or ?, as given.
func pathAndQuery(rest string) string {
	if i := strings.IndexAny(rest, "/?"); i >= 0 {
		return rest[i:]
	}
	return ""
}

// uriChars are the characters RFC 3986 lets a path and a query hold as
// they are (3.3, 3.4): unreserved, sub-delims, ":" and "@" (pchar), "/" and
// "?". "#" never reaches here (NormalizeURL).
const uriChars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~" + "!$&'()*+,;=" + ":@/?"

// isURIPathAndQuery tells whether s, a path and a query as given, holds
// only uriChars and percent escapes of two hex digits, in either case.
func isURIPathAndQuery(s string) bool {
	for i := 0; i < len(s); i++ {
		switch {
		case s[i] == '%':
			if i+2 >= len(s) || !isHex(s[i+1]) || !isHex(s[i+2]) {
				return false
			}
			i += 2
		case strings.IndexByte(uriChars, s[i]) < 0:
			return false
		}
	}
	return true
}

// isHex tells whether c is a hex digit, in either case.
func isHex(c byte) bool {
	return strings.IndexByte("0123456789abcdefABCDEF", c) >= 0
}
