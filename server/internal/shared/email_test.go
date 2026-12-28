package shared_test

import (
	"encoding/json"
	"os"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestNormalizeEmail(t *testing.T) {
	for in, want := range map[string]string{
		"  Alice@Corp.COM\t\n": "alice@corp.com",
		"ÉLODIE@EXÄMPLE.COM":   "Élodie@exÄmple.com",   // A-Z only (M8 P5 spec §2.6)
		"\xc2\xa0bob@corp.com": "\xc2\xa0bob@corp.com", // U+00A0 is no ASCII white space: kept, and ValidEmail refuses it
	} {
		if got := shared.NormalizeEmail(in); got != want {
			t.Errorf("NormalizeEmail(%q) = %q, want %q", in, got, want)
		}
	}
}

// The cases follow Django 5.2's own tests of EmailValidator
// (tests/validators/tests.py) where they apply to normalized addresses, less
// what rule P refuses: anything that is not printable ASCII (M8 P5 spec §2.6).
var (
	validEmails = []string{
		"email@here.com",
		"weirder-email@here.and.there.com",
		"email@[127.0.0.1]",
		"email@[2001:dB8::1]",
		"email@[2001:db8:0:0:0:0:0:1]",
		"email@[::fffF:127.0.0.1]",
		"example@valid-----hyphens.com",
		"example@valid-with-hyphens.com",
		"email@localhost",
		`"test@test"@example.com`,
		"example@atm." + strings.Repeat("a", 63),
		"example@" + strings.Repeat("a", 63) + ".atm",
		"example@" + strings.Repeat("a", 63) + "." + strings.Repeat("b", 10) + ".atm",
		"a.b+c@sub.example.co.uk",
		"x@xn--80ak6aa92e.xn--p1ai",
	}
	invalidEmails = []string{
		"",
		"abc",
		"abc@",
		"@abc.com",
		"a @x.cz",
		"abc@.com",
		"something@@somewhere.com",
		"email@127.0.0.1",
		"email@[127.0.0.256]",
		"email@[2001:db8::12345]",
		"email@[2001:db8:0:0:0:0:1]",
		"email@[::ffff:127.0.0.256]",
		"email@[2001:dg8::1]",
		"email@[2001:dG8:0:0:0:0:0:1]",
		"email@[::fTzF:127.0.0.1]",
		"example@invalid-.com",
		"example@-invalid.com",
		"example@invalid.com-",
		"example@inv-.alid-.com",
		"example@inv-.-alid.com",
		"test@example.com\n\n<script src=\"x.js\">",
		"\"\\\t\"@here.com", // an escaped tab: Django accepts it, rule P refuses what is not printable ASCII
		"trailingdot@shouldfail.com.",
		"a@b.com\n",
		"a\n@b.com",
		`"test@test"\n@example.com`,
		"a@[127.0.0.1]\n",
		"example@atm." + strings.Repeat("a", 64),
		"example@" + strings.Repeat("b", 64) + ".atm.localhost",
		"example@atm." + strings.Repeat("a", 59) + "xn--", // a TLD ends in a letter
		"a@b",
		"a@b.c",
		"a@b.c0m",
		"a..b@c.com",
		".a@c.com",
		"a.@c.com",
		"test@domain.with.idn.tld.उदाहरण.परीक्षा", // an internationalised domain only in its xn-- form
		"elodie@exämple.com",
		"ıſ@example.com",     // Python's IGNORECASE matched ı and ſ with [A-Z]
		"élodie@exämple.com", // Django's local part is ASCII
		"é@x.com",
		"a@😀.com",
		`"a b"@example.com`,
		"a@ex\xe3\x80\x80ample.com", // U+3000: Django accepts it in a domain; rule P refuses what is not printable ASCII
		strings.Repeat("a", 64) + "@" + strings.Repeat("b", 63) + "." + strings.Repeat("c", 63) + "." + strings.Repeat("d", 60) + ".com",
	}
)

// An address is storable when it is UTF-8 without a NUL, whatever rule P
// says of it: a Unicode domain is, a byte that is not UTF-8 or a NUL is not
// (M8 P5 whole-branch review, M3).
func TestStorableEmail(t *testing.T) {
	for email, want := range map[string]bool{
		"alice@corp.com": true, "ab@bücher.de": true, "ıſ@example.com": true,
		"ab@b\xfccher.de": false, "alice@corp.com\x00": false, "\xff": false,
	} {
		if got := shared.StorableEmail(email); got != want {
			t.Errorf("StorableEmail(%q) = %v, want %v", email, got, want)
		}
	}
}

func TestValidEmail(t *testing.T) {
	for _, e := range validEmails {
		if !shared.ValidEmail(e) {
			t.Errorf("ValidEmail(%q) = false, want true", e)
		}
	}
	for _, e := range invalidEmails {
		if shared.ValidEmail(e) {
			t.Errorf("ValidEmail(%q) = true, want false", e)
		}
	}
}

// Rule P on the raw input (M8 P5 spec §2.6, R4): every address of
// api/testdata/email-address.json is valid or not, by
// ValidEmail(NormalizeEmail(raw)), as the file says; the web's
// checkEmailValidity reads the same file (web/packages/utils/src/
// string.test.ts). Each pair is what NormalizeEmail makes of a raw input,
// which it keeps as it is.
func TestEmailAddressVectors(t *testing.T) {
	data, err := os.ReadFile("../../../api/testdata/email-address.json")
	if err != nil {
		t.Fatal(err)
	}
	type row struct {
		Name string `json:"name"`
		Raw  string `json:"raw"`
	}
	var vectors struct {
		Valid      []row `json:"valid"`
		Invalid    []row `json:"invalid"`
		Normalized []struct {
			Raw        string `json:"raw"`
			Normalized string `json:"normalized"`
		} `json:"normalized"`
	}
	if err := json.Unmarshal(data, &vectors); err != nil {
		t.Fatal(err)
	}
	if len(vectors.Valid) == 0 || len(vectors.Invalid) == 0 || len(vectors.Normalized) == 0 {
		t.Fatalf("email-address.json lacks a list: len(vectors.Valid) = %d; len(vectors.Invalid) = %d; len(vectors.Normalized) = %d", len(vectors.Valid), len(vectors.Invalid), len(vectors.Normalized))
	}
	for _, list := range []struct {
		want bool
		rows []row
	}{{true, vectors.Valid}, {false, vectors.Invalid}} {
		for _, r := range list.rows {
			t.Run(r.Name, func(t *testing.T) {
				if got := shared.ValidEmail(shared.NormalizeEmail(r.Raw)); got != list.want {
					t.Errorf("ValidEmail(NormalizeEmail(%+q)) = %v, want %v", r.Raw, got, list.want)
				}
			})
		}
	}
	for _, p := range vectors.Normalized {
		if got := shared.NormalizeEmail(p.Raw); got != p.Normalized || shared.NormalizeEmail(got) != got {
			t.Errorf("NormalizeEmail(%+q) = %+q, want %+q, kept by a second NormalizeEmail", p.Raw, got, p.Normalized)
		}
	}
}

func TestValidEmailLengthLimit(t *testing.T) {
	address := func(last int) string {
		return strings.Repeat("a", 64) + "@" + strings.Repeat("b", 63) + "." + strings.Repeat("c", 63) + "." + strings.Repeat("d", last) + ".com"
	}
	if at255 := address(58); len(at255) != 255 || !shared.ValidEmail(at255) {
		t.Errorf("a %d-character address: valid = %v, want true", len(at255), shared.ValidEmail(at255))
	}
	// Longer than users.email holds, though Django allows 320.
	if at256 := address(59); len(at256) != 256 || shared.ValidEmail(at256) {
		t.Errorf("a %d-character address is valid, want invalid", len(at256))
	}
}
