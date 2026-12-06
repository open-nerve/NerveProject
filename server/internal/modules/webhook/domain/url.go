package domain

import (
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// maxURLBytes is the longest URL a webhook stores, in bytes of its
// normalized form, all ASCII (M8 design 3.5, M8 P2b spec R4).
const maxURLBytes = 1024

// defaultPorts are the ports a URL of each scheme names by naming none.
var defaultPorts = map[string]string{"http": "80", "https": "443"}

// NormalizeURL is raw as a webhook stores it, or why it cannot (M8 design
// 3.5, M8 P2b spec §2.6, R4): the form its uniqueness compares, Admit
// checks and P2c dials. Surrounding white space trimmed; an http or https
// URL, its scheme lower case; no credentials, no fragment, not even an
// empty one; a host name in the lower-case ASCII asciiHost gives it (IDNA,
// punycode for its Unicode labels), an IPv6 literal in its canonical form
// and in brackets, an IPv4 literal as it is, never a zone; a port of 1 to
// 65535 as a plain number, none for the scheme's default; the path and the
// query byte for byte, never decoded or sorted. A host's trailing dot, an
// empty path or /, and a trailing ? stay as given: they evade no address
// rule, which judges the resolved addresses, and only let two webhooks
// post to one receiver (re-105 m5). What is stored is ASCII, so a raw
// non-ASCII character in the path or the query is refused (it is sent
// percent-encoded anyway; re-105 I3), as are control characters and
// invalid UTF-8, which url.Parse or that rule refuse. A missing URL, or one
// longer than maxURLBytes once normalized, is a validation_failed on url,
// required or too_long; any other refusal is ErrURLNotAllowed.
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
	normalized := u.Scheme + "://" + host + port + pathAndQuery(rest)
	if !isASCII(normalized) {
		return "", ErrURLNotAllowed
	}
	if len(normalized) > maxURLBytes {
		return "", shared.Invalid(shared.FieldError{Field: "url", Code: shared.FieldTooLong, Message: "must be at most 1024 bytes"})
	}
	return normalized, nil
}

// normalHost is the host name or IP literal name as stored, and whether
// it is one. An IP literal never goes through asciiHost; url.Parse takes
// an IPv6 one only in brackets and an IPv4 one only out of them. An opaque
// URL has no host.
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
	ascii, err := asciiHost(name)
	if err != nil {
		return "", false
	}
	ascii = strings.ToLower(ascii)
	return ascii, isHostName(ascii)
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

// isASCII tells whether every byte of s is ASCII.
func isASCII(s string) bool {
	for i := range len(s) {
		if s[i] >= utf8.RuneSelf {
			return false
		}
	}
	return true
}
