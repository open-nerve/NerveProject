package idna_test

import (
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/idna"
)

// label is a label of n letters c.
func label(c string, n int) string { return strings.Repeat(c, n) }

// ASCII is a host name's lower-case ASCII form, its Unicode labels in punycode, by the real IDNA
// (M8 P2b spec §2.6, R4): what NormalizeURL stores and Admit looks up. A trailing dot stays.
func TestASCIIConvertsAHostName(t *testing.T) {
	longest := strings.Join([]string{label("a", 63), label("b", 63), label("c", 63), label("d", 61)}, ".")
	for _, tt := range []struct{ host, want string }{
		{"bücher.example", "xn--bcher-kva.example"},
		{"BÜCHER.Example", "xn--bcher-kva.example"},
		{"faß.example", "xn--fa-hia.example"},
		{"Example.COM", "example.com"},
		{"example.com", "example.com"},
		{"xn--bcher-kva.example", "xn--bcher-kva.example"},
		{"example.com.", "example.com."},
		{"localhost", "localhost"},
		{label("a", 63) + ".example", label("a", 63) + ".example"},
		{label("ü", 30) + ".example", "xn--" + "tda" + label("a", 29) + ".example"},
		{longest, longest},
		{longest + ".", longest + "."},
	} {
		if got, err := idna.ASCII(tt.host); err != nil || got != tt.want {
			t.Errorf("ASCII(%q) = %q, %v; want %q", tt.host, got, err, tt.want)
		}
	}
	if len(longest) != 253 {
		t.Fatalf("the longest name has %d bytes, not 253", len(longest))
	}
}

// ASCII refuses a host name the Lookup profile refuses, an empty label, a label longer than 63 bytes in
// ASCII and a name longer than 253 (M8 P2b spec §2.6): NormalizeURL answers webhook.url_not_allowed.
func TestASCIIRefusesWhatIsNoHostName(t *testing.T) {
	longest := strings.Join([]string{label("a", 63), label("b", 63), label("c", 63), label("d", 61)}, ".")
	for _, tt := range []struct{ name, host string }{
		{"a leading hyphen", "-example.com"},
		{"hyphens in the third and fourth places", "ab--cd.example"},
		{"an underscore", "exa_mple.com"},
		{"a space", "ex ample.com"},
		{"a slash", "exa/mple.com"},
		{"an at sign", "exa@mple.com"},
		{"a colon", "exa:mple.com"},
		{"a percent sign", "ex%ample.com"},
		{"bad punycode", "xn--a.example"},
		{"a joiner out of context", "a\u200db.example"},
		{"a C1 control", "b\u0085cher.example"},
		{"invalid UTF-8", "b\xffcher.example"},
		{"empty", ""},
		{"an empty label", "a..example"},
		{"a leading dot", ".example"},
		{"two trailing dots", "example.com.."},
		{"a label of 64 bytes", label("a", 64) + ".example"},
		{"a Unicode label of 66 bytes in punycode", label("ü", 60) + ".example"},
		{"a name of 254 bytes", longest + "d"},
	} {
		if got, err := idna.ASCII(tt.host); err == nil {
			t.Errorf("%s: ASCII(%q) = %q; want an error", tt.name, tt.host, got)
		}
	}
}
