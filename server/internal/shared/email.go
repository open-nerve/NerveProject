package shared

import (
	"net/netip"
	"regexp"
	"strings"
	"unicode/utf8"
)

// MaxEmailLength is the length of users.email, varchar(255), in characters.
// The rules of e-mail addresses are shared: an invitation's address must
// compare with an account's by the same rules (M3 design 3.13).
const MaxEmailLength = 255

// Rule P, the one rule of e-mail addresses of nerve and the pages (M8 P5 spec
// §2.6, R4; M3-08), is three steps on the raw input: (1) trim ASCII white
// space from both ends, nothing else; (2) require every character to be
// printable ASCII, so that an internationalised domain comes only in its
// xn-- form; (3) fold A–Z to a–z, nothing else. NormalizeEmail does (1) and
// (3), ValidEmail (2) and the structure; the rule is
// ValidEmail(NormalizeEmail(raw)). The web's checkEmailValidity
// (web/packages/utils/src/string.ts) is the same rule, and
// api/testdata/email-address.json pins the two to the same answers.

// asciiSpace is what rule P trims: the space, \t, \n, \v, \f and \r.
const asciiSpace = " \t\n\v\f\r"

// NormalizeEmail is how an address is compared and stored: trimmed of ASCII
// white space, A–Z in lower case. Nothing else changes: a Unicode case
// mapping would turn İ (U+0130) and K (U+212A) into ASCII before ValidEmail
// sees them, and strings.TrimSpace would take U+0085 and U+00A0, which the
// web does not (M8 P5 spec §2.6).
func NormalizeEmail(s string) string {
	b := []byte(strings.Trim(s, asciiSpace))
	for i, c := range b {
		if 'A' <= c && c <= 'Z' {
			b[i] = c + 'a' - 'A'
		}
	}
	return string(b)
}

// StorableEmail reports whether an address NormalizeEmail gave could be an
// account's at all: UTF-8 without a NUL, the text users.email holds; the
// database refuses to compare anything else (SQLSTATE 22021). A lookup that
// must find an account made before rule P, by an address ValidEmail refuses
// (the administrator's commands, M8 P5 spec §2.6 item 7), asks this instead,
// and an address it refuses is no account's, not looked up. Login asks
// ValidEmail, which implies it.
func StorableEmail(email string) bool {
	return utf8.ValidString(email) && strings.IndexByte(email, 0) < 0
}

// ValidEmail reports whether an address NormalizeEmail gave is acceptable
// (M2 design 4.2, M8 P5 spec §2.6): at most 255 characters, split at the
// last @ into a local part and a domain, by Django 5.2's EmailValidator
// (django/core/validators.py, which Plane uses: plane/apps/api/plane/
// authentication/adapter/base.py:79) without its Unicode. Every class below
// is printable ASCII, so an address that matches is printable ASCII: rule
// P's second step. The classes take A–Z beside a–z, as Django's IGNORECASE
// does for ASCII; NormalizeEmail's fold is what makes two spellings one
// address.
func ValidEmail(email string) bool {
	// a byte a character: anything that is not ASCII is refused below
	if len(email) > MaxEmailLength {
		return false
	}
	at := strings.LastIndexByte(email, '@')
	if at < 0 {
		return false
	}
	user, domain := email[:at], email[at+1:]
	if !emailUser.MatchString(user) {
		return false
	}
	if domain == "localhost" || emailDomain.MatchString(domain) {
		return true
	}
	// A literal address, bracketed, as Django's validate_ipv46_address and
	// Go's netip.ParseAddr read it; the class leaves out an IPv6 zone.
	m := emailLiteral.FindStringSubmatch(domain)
	if m == nil {
		return false
	}
	_, err := netip.ParseAddr(m[1])
	return err == nil
}

// The regular expressions of Django's EmailValidator, ASCII only, with every
// look-around rewritten for RE2 into the equivalent explicit form: a domain
// label of 1–63 letters, digits and hyphens neither starts nor ends with a
// hyphen; a quoted local part holds printable ASCII, a quote or a backslash
// escaped, never a space.
const (
	emailLetterDigit = `a-zA-Z0-9`
	emailLabel       = `[` + emailLetterDigit + `](?:[` + emailLetterDigit + `-]{0,61}[` + emailLetterDigit + `])?`
	emailTLD         = `\.(?:[a-zA-Z][a-zA-Z-]{0,61}[a-zA-Z]|[xX][nN]--[a-zA-Z0-9]{1,59})`
	emailAtom        = "[-!#$%&'*+/=?^_`{|}~0-9a-zA-Z]+"
	emailQuoted      = `"(?:[!#-\[\]-~]|\\[!-~])*"`
)

var (
	emailUser    = regexp.MustCompile(`^(?:` + emailAtom + `(?:\.` + emailAtom + `)*|` + emailQuoted + `)$`)
	emailDomain  = regexp.MustCompile(`^` + emailLabel + `(?:\.` + emailLabel + `)*` + emailTLD + `$`)
	emailLiteral = regexp.MustCompile(`^\[([a-fA-F0-9:.]+)\]$`)
)
