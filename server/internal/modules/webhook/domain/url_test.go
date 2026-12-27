package domain_test

import (
	"errors"
	"net/netip"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// errRefusedName is the fake adapter's refusal.
var errRefusedName = errors.New("fake IDNA: not a host name")

// longHost is a Unicode host name whose ASCII form, as fakeHosts answers it, makes a URL of more than
// 1024 bytes: the longest multibyte input on the host's side.
var longHost = strings.Repeat("ü", 400) + ".example"

// fakeHosts stands in for the IDNA adapter, NormalizeURL's asciiHost (M8 P2b spec §2.6): an ASCII name
// comes back as it is, case and all, so that the lowercasing is NormalizeURL's; the Unicode names it
// knows, as their punycode; a name it refuses, with the partial answer and the error the real adapter
// gives; any other, refused. An IP literal must never reach it.
func fakeHosts(t *testing.T) func(string) (string, error) {
	return func(host string) (string, error) {
		if _, err := netip.ParseAddr(host); err == nil {
			t.Errorf("the IP literal %q went through IDNA", host)
			return host, nil
		}
		switch host {
		case "bücher.example":
			return "xn--bcher-kva.example", nil
		case "１２７．０．０．１":
			return "127.0.0.1", nil
		case "０１７７．０．０．１":
			return "0177.0.0.1", nil
		case longHost:
			return "xn--" + strings.Repeat("tda", 340) + ".example", nil
		case "odd.example":
			return "evil.example/x@", nil
		case "-example.com", "exa_mple.com":
			return host, errRefusedName
		}
		for _, c := range []byte(host) {
			if c >= 0x80 {
				return "", errRefusedName
			}
		}
		return host, nil
	}
}

// NormalizeURL stores the URL by the rules of M8 P2b spec §2.6 and R4: trimmed, its scheme and host
// lower case, the host through IDNA, an IPv6 literal canonical, the port a number without the scheme's
// default, the path and the query byte for byte; and the whole of it ASCII, at most 1024 bytes.
func TestNormalizeURLStoresTheNormalForm(t *testing.T) {
	pad := strings.Repeat("a", 1024-len("https://example.com/"))
	for _, tt := range []struct{ name, raw, want string }{
		{"as it is", "https://example.com/hook", "https://example.com/hook"},
		{"white space around trimmed", "  https://example.com/hook\t\n", "https://example.com/hook"},
		{"scheme lower case", "HTTPS://example.com/hook", "https://example.com/hook"},
		{"host lower case", "https://EXAMPLE.Com/hook", "https://example.com/hook"},
		{"Unicode host to punycode", "https://bücher.example/hook", "https://xn--bcher-kva.example/hook"},
		{"escaped Unicode host to punycode", "https://b%C3%BCcher.example/hook", "https://xn--bcher-kva.example/hook"},
		{"https's 443 dropped", "https://example.com:443/hook", "https://example.com/hook"},
		{"https's 443 dropped after an IPv6 literal", "https://[2001:db8::1]:443/hook", "https://[2001:db8::1]/hook"},
		{"http's 80 dropped", "http://example.com:80/hook", "http://example.com/hook"},
		{"443 kept for http", "http://example.com:443/hook", "http://example.com:443/hook"},
		{"80 kept for https", "https://example.com:80/hook", "https://example.com:80/hook"},
		{"another port kept", "https://example.com:8443/hook", "https://example.com:8443/hook"},
		{"the highest port", "https://example.com:65535/hook", "https://example.com:65535/hook"},
		{"leading zeros of a port dropped", "https://example.com:08443/hook", "https://example.com:8443/hook"},
		{"080 is http's default", "http://example.com:080/hook", "http://example.com/hook"},
		{"000443 is https's default", "https://example.com:000443/hook", "https://example.com/hook"},
		{"IPv6 literal canonical", "http://[0:0:0:0:0:0:0:1]:8080/hook", "http://[::1]:8080/hook"},
		{"IPv6 literal lower case", "http://[::A]/hook", "http://[::a]/hook"},
		{"IPv4-mapped IPv6 literal", "http://[::ffff:10.0.0.1]/hook", "http://[::ffff:10.0.0.1]/hook"},
		{"IPv4 literal", "http://10.0.0.1:8080/hook", "http://10.0.0.1:8080/hook"},
		{"an IPv4 literal in full-width digits", "http://１２７．０．０．１/hook", "http://127.0.0.1/hook"},
		{"a name of a number before the last label", "https://123.example.com/hook", "https://123.example.com/hook"},
		{"a name that ends in letters after 0x", "https://hooks.0xgg/hook", "https://hooks.0xgg/hook"},
		{"path and query byte for byte", "https://example.com/A/%2f/b?y=2&x=1&x=%41", "https://example.com/A/%2f/b?y=2&x=1&x=%41"},
		{"every character RFC 3986 lets a path and a query hold", "https://example.com/AZaz09-._~!$&'()*+,;=:@/x?AZaz09-._~!$&'()*+,;=:@/?x",
			"https://example.com/AZaz09-._~!$&'()*+,;=:@/x?AZaz09-._~!$&'()*+,;=:@/?x"},
		{"escapes in mixed case as written", "https://example.com/%2f%2F%c3%A9?q=%c3%A9%5B%5d", "https://example.com/%2f%2F%c3%A9?q=%c3%A9%5B%5d"},
		{"a ? inside the query", "https://example.com/hook?a=1?b=2", "https://example.com/hook?a=1?b=2"},
		{"a host's trailing dot kept", "https://example.com./hook", "https://example.com./hook"},
		{"a trailing ? kept", "https://example.com/hook?", "https://example.com/hook?"},
		{"no path kept", "https://example.com", "https://example.com"},
		{"the path / kept", "https://example.com/", "https://example.com/"},
		{"a query without a path", "https://example.com?x=1/2", "https://example.com?x=1/2"},
		{"1024 bytes", "https://example.com/" + pad, "https://example.com/" + pad},
		{"1024 bytes once normalized", "https://example.com:443/" + pad, "https://example.com/" + pad},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got, err := domain.NormalizeURL(tt.raw, fakeHosts(t))
			if err != nil || got != tt.want {
				t.Errorf("NormalizeURL(%q) = %q, %v; want %q", tt.raw, got, err, tt.want)
			}
		})
	}
}

// Every URL NormalizeURL cannot store, or whose syntax is not that of M8 P2b spec §2.6, is refused with
// webhook.url_not_allowed, whose words do not tell why (R3); raw non-ASCII in the path or the query is
// one, the longest multibyte path too: a refusal, never an oversize result.
func TestNormalizeURLRefusesWhatItCannotStore(t *testing.T) {
	for _, tt := range []struct{ name, raw string }{
		{"ftp", "ftp://example.com/hook"},
		{"file", "file:///etc/passwd"},
		{"javascript", "javascript:alert(1)"},
		{"no scheme", "example.com/hook"},
		{"a scheme-relative URL", "//example.com/hook"},
		{"opaque", "http:example.com"},
		{"no host", "https:///hook"},
		{"no host before a port", "https://:443/hook"},
		{"user and password", "https://user:pass@example.com/hook"},
		{"user", "https://user@example.com/hook"},
		{"empty user", "https://@example.com/hook"},
		{"fragment", "https://example.com/hook#part"},
		{"empty fragment", "https://example.com/hook#"},
		{"IPv6 zone", "http://[fe80::1%25en0]/hook"},
		{"IPv4 in brackets", "http://[10.0.0.1]/hook"},
		{"IPv6 without brackets", "http://::1/hook"},
		{"empty port", "https://example.com:/hook"},
		{"empty port after an IPv6 literal", "http://[::1]:/hook"},
		{"port 0", "https://example.com:0/hook"},
		{"port 000", "https://example.com:000/hook"},
		{"port 65536", "https://example.com:65536/hook"},
		{"a port past 64 bits", "https://example.com:99999999999999999999/hook"},
		{"a name IDNA refuses with a partial answer", "https://-example.com/hook"},
		{"a name IDNA refuses", "https://exa_mple.com/hook"},
		{"an answer that is no host name", "https://odd.example/hook"},
		{"an escaped percent sign in the host", "https://ex%25ample.com/hook"},
		{"an octal IPv4", "http://0177.0.0.1/hook"},
		{"an octal IPv4 in full-width digits", "http://０１７７．０．０．１/hook"},
		{"a short IPv4", "http://127.1/hook"},
		{"an IPv4 in one number", "http://2130706433/hook"},
		{"a hexadecimal IPv4", "http://0x7f000001/hook"},
		{"a hexadecimal last label, upper case", "http://127.0.0.0X1/hook"},
		{"an IPv4 of five numbers", "http://1.2.3.4.5/hook"},
		{"an IPv4 with a trailing dot", "http://127.0.0.1./hook"},
		{"a name that ends in a number", "https://hooks.123/hook"},
		{"a name that ends in 0x", "https://hooks.0x/hook"},
		{"NUL", "https://example.com/a\x00b"},
		{"DEL", "https://example.com/a\x7fb"},
		{"a tab inside", "https://example.com/a\tb"},
		{"a C1 control", "https://example.com/a\u0085b"},
		{"invalid UTF-8 in the path", "https://example.com/\xff"},
		{"invalid UTF-8 in the host", "https://b\xffcher.example/hook"},
		{"raw non-ASCII in the path", "https://example.com/bücher"},
		{"raw non-ASCII in the query", "https://example.com/hook?q=bücher"},
		{"raw non-ASCII in the path after a Unicode host", "https://bücher.example/bücher"},
		{"1024 three-byte characters in the path", "https://example.com/" + strings.Repeat("€", 1024)},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got, err := domain.NormalizeURL(tt.raw, fakeHosts(t))
			if !errors.Is(err, domain.ErrURLNotAllowed) || got != "" {
				t.Errorf("NormalizeURL(%q) = %q, %v; want webhook.url_not_allowed alone", tt.raw, got, err)
			}
		})
	}
}

// The path and the query hold only what RFC 3986 lets them hold as they are (pchar, "/" and "?") and
// well-formed percent escapes; anything else is webhook.url_not_allowed (M8 P2b spec §2.6): net/http writes
// the query into the request line as it is stored and re-encodes the path, so a URL that holds anything
// else would not be sent as it is stored.
func TestNormalizeURLRefusesWhatRFC3986DoesNotAllowInThePathOrQuery(t *testing.T) {
	cells := []struct{ name, raw string }{
		{"a space in the path", "https://example.com/a b"},
		{"a space in the query", "https://example.com/hook?x=a b"},
		{"a stray % at the query's end", "https://example.com/hook?x=100%"},
		{"a stray % before letters", "https://example.com/hook?x=50%off"},
		{"a % with one hex digit at the end", "https://example.com/hook?x=%4"},
		{"a % with one hex digit", "https://example.com/hook?x=%4g"},
		{"%zz in the query", "https://example.com/hook?x=%zz"},
	}
	for _, c := range []string{`"`, "<", ">", `\`, "^", "`", "{", "|", "}", "[", "]"} {
		cells = append(cells, struct{ name, raw string }{c + " in the path", "https://example.com/a" + c + "b"},
			struct{ name, raw string }{c + " in the query", "https://example.com/hook?x=a" + c + "b"})
	}
	for _, tt := range cells {
		t.Run(tt.name, func(t *testing.T) {
			got, err := domain.NormalizeURL(tt.raw, fakeHosts(t))
			if !errors.Is(err, domain.ErrURLNotAllowed) || got != "" {
				t.Errorf("NormalizeURL(%q) = %q, %v; want webhook.url_not_allowed alone", tt.raw, got, err)
			}
		})
	}
}

// A host name longer than 1024 bytes as given never reaches asciiHost, whose cost grows with its labels
// (maxRawHostBytes): it is webhook.url_not_allowed, as the real adapter answers a name too long for DNS. One
// of 1024 bytes still goes through it.
func TestNormalizeURLRefusesALongHostBeforeIDNA(t *testing.T) {
	for _, tt := range []struct {
		name, host, want string
		bytes, calls     int
	}{
		{"1024 bytes", strings.Repeat("ü", 508) + ".example", "https://xn--long.example/hook", 1024, 1},
		{"1025 bytes", "a" + strings.Repeat("ü", 508) + ".example", "", 1025, 0},
	} {
		t.Run(tt.name, func(t *testing.T) {
			if len(tt.host) != tt.bytes {
				t.Fatalf("the host is %d bytes, want %d", len(tt.host), tt.bytes)
			}
			calls := 0
			asciiHost := func(string) (string, error) { calls++; return "xn--long.example", nil }
			got, err := domain.NormalizeURL("https://"+tt.host+"/hook", asciiHost)
			if calls != tt.calls || got != tt.want || (tt.want == "") != errors.Is(err, domain.ErrURLNotAllowed) {
				t.Errorf("NormalizeURL(a %d-byte host) = %q, %v after %d calls of asciiHost; want %q after %d", len(tt.host), got, err,
					calls, tt.want, tt.calls)
			}
		})
	}
}

// A URL that is missing, or longer than 1024 bytes once normalized, is a validation_failed on url:
// required or too_long (M8 P2b spec §2.6, R3); the longest one through IDNA too, a refusal and never an
// oversize result.
func TestNormalizeURLRefusesAMissingOrLongURL(t *testing.T) {
	for _, tt := range []struct{ name, raw, code string }{
		{"empty", "", shared.FieldRequired},
		{"white space", " \t\n", shared.FieldRequired},
		{"1025 bytes", "https://example.com/" + strings.Repeat("a", 1025-len("https://example.com/")), shared.FieldTooLong},
		{"a host longer than 1024 bytes in punycode", "https://" + longHost + "/hook", shared.FieldTooLong},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got, err := domain.NormalizeURL(tt.raw, fakeHosts(t))
			var e *shared.Error
			if !errors.As(err, &e) || e.Code != shared.CodeValidationFailed || len(e.Fields) != 1 ||
				e.Fields[0].Field != "url" || e.Fields[0].Code != tt.code || got != "" {
				t.Errorf("NormalizeURL(%q) = %q, %v; want validation_failed with url %s alone", tt.raw, got, err, tt.code)
			}
		})
	}
}
