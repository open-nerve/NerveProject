package paramshape

import (
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"reflect"
	"slices"
	"strings"
	"testing"
	"unicode/utf8"
)

const (
	listRoute = "GET /api/v0/workspaces/{slug}/things"
	readRoute = "GET /api/v0/workspaces/{slug}/things/{name}"
)

// things is what bodyshapegen writes for a module with two operations: a
// list with a boolean, a parameter that repeats and two that do not, and
// one that takes no query parameter, which has no entry.
func things() Table {
	return Table{listRoute: {"archived": {Boolean: true}, "cursor": {}, "day": {Repeats: true}, "kind": {}}}
}

// request is a GET whose route is pattern, as the router hands it on:
// target's query as written, the path parameters values by name.
func request(t *testing.T, pattern, target string, values map[string]string) *http.Request {
	t.Helper()
	r, err := http.NewRequest(http.MethodGet, "http://127.0.0.1"+target, nil)
	if err != nil {
		t.Fatal(err)
	}
	r.Pattern = pattern
	for name, value := range values {
		r.SetPathValue(name, value)
	}
	return r
}

// refusal is err, an *Error: its status and code, and each field with its
// code; "" for none.
func refusal(t *testing.T, err error) string {
	t.Helper()
	if err == nil {
		return ""
	}
	var e *Error
	if !errors.As(err, &e) {
		t.Fatalf("error = %v, want an *Error", err)
	}
	s := fmt.Sprintf("%d %s", e.ProblemStatus(), e.ProblemCode())
	for _, f := range e.Fields {
		s += fmt.Sprintf(" %q:%s", f.ProblemField(), f.ProblemCode())
	}
	return s
}

// A query is the operation's own parameters, each once but the one that
// repeats, a boolean spelled true or false; every parameter that breaks it
// is in the one 422, in name order. A query that does not decode is 400: Go
// would drop the pair it cannot read and answer a broader question.
func TestCheckTheQuery(t *testing.T) {
	const invalid, bad = "422 validation_failed", "400 bad_request"
	tests := []struct{ name, query, want string }{
		{"none", "", ""},
		{"each declared once", "archived=true&cursor=c&kind=a", ""},
		{"a boolean false", "archived=false", ""},
		{"a parameter that repeats", "day=1&day=2&day=1", ""},
		{"an escaped name is the name it decodes to", "arch%69ved=true", ""},
		{"a value left empty is a value", "kind=&cursor", ""},
		{"a value is not looked at", "kind=%00%FF", ""},
		{"a misspelled name", "archive=true", invalid + ` "archive":not_allowed`},
		{"a name in another case", "Archived=true", invalid + ` "Archived":not_allowed`},
		{"a name left empty", "=x", invalid + ` "":not_allowed`},
		{"a name twice", "kind=a&kind=b", invalid + ` "kind":not_allowed`},
		{"a name twice alike", "kind=a&kind=a", invalid + ` "kind":not_allowed`},
		{"a boolean twice", "archived=true&archived=no", invalid + ` "archived":not_allowed`},
		{"a boolean as a number", "archived=1", invalid + ` "archived":invalid_format`},
		{"a boolean in another case", "archived=True", invalid + ` "archived":invalid_format`},
		{"a boolean left empty", "archived", invalid + ` "archived":invalid_format`},
		{"every problem, in name order", "page=2&kind=a&archived=yes&kind=b&per_page=5",
			invalid + ` "archived":invalid_format "kind":not_allowed "page":not_allowed "per_page":not_allowed`},
		{"a semicolon", "archived=true;x=1", bad},
		{"an escape cut short", "kind=%zz&page=2", bad},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			query, err := things().Check(request(t, listRoute, "/api/v0/workspaces/acme/things?"+tt.query, map[string]string{"slug": "acme"}))

			if got := refusal(t, err); got != tt.want {
				t.Fatalf("Check(?%s) = %q, want %q", tt.query, got, tt.want)
			}
			if err != nil {
				return
			}
			if want, _ := url.ParseQuery(tt.query); !reflect.DeepEqual(query, want) {
				t.Errorf("Check(?%s) answers the query %v, want %v", tt.query, query, want)
			}
		})
	}
}

// An operation without an entry takes no query parameter.
func TestCheckAnOperationWithoutParameters(t *testing.T) {
	values := map[string]string{"slug": "acme", "name": "a"}
	if _, err := things().Check(request(t, readRoute, "/api/v0/workspaces/acme/things/a", values)); err != nil {
		t.Errorf("Check() without a query = %v, want nil", err)
	}
	_, err := things().Check(request(t, readRoute, "/api/v0/workspaces/acme/things/a?cursor=c", values))
	if got, want := refusal(t, err), `422 validation_failed "cursor":not_allowed`; got != want {
		t.Errorf("Check(?cursor=c) = %q, want %q", got, want)
	}
}

// A path is text: UTF-8 without a NUL, which the database takes in no
// text. The 400 names each parameter that is not, before the query is
// looked at.
func TestCheckThePath(t *testing.T) {
	const bad = "400 bad_request"
	tests := []struct{ name, target, slug, value, want string }{
		{"text", "/api/v0/workspaces/caf%C3%A9/things/a%2Fb", "café", "a/b", ""},
		{"a NUL", "/api/v0/workspaces/ac%00me/things/a", "ac\x00me", "a", bad + ` "slug":invalid_format`},
		{"bytes that are not UTF-8", "/api/v0/workspaces/acme/things/%FF", "acme", "\xff", bad + ` "name":invalid_format`},
		{"both, and a wrong query", "/api/v0/workspaces/%C3/things/%00?page=2", "\xc3", "\x00", bad + ` "slug":invalid_format "name":invalid_format`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := things().Check(request(t, readRoute, tt.target, map[string]string{"slug": tt.slug, "name": tt.value}))

			if got := refusal(t, err); got != tt.want {
				t.Errorf("Check(%s) = %q, want %q", tt.target, got, tt.want)
			}
		})
	}
}

// The answer stays small, whatever the query: at most 16 problems, each
// name at most 256 bytes, cut at a character and ending with an ellipsis.
// Names cut to the same text are said once.
func TestTheAnswerToALongQueryStaysSmall(t *testing.T) {
	var many []string
	for i := range 40 {
		many = append(many, fmt.Sprintf("p%02d=1", i))
	}
	long := strings.Repeat("é", 200)
	for _, tt := range []struct {
		name, query string
		fields      int
		first       string
	}{
		{"many names", strings.Join(many, "&"), 16, "p00"},
		{"names of 400 bytes that differ at the end", url.QueryEscape(long+"a") + "=1&" + url.QueryEscape(long+"b") + "=1", 1, strings.Repeat("é", 126) + "…"},
		{"a name of 256 bytes", strings.Repeat("n", 256) + "=1", 1, strings.Repeat("n", 256)},
		{"a name of 257 bytes", strings.Repeat("n", 257) + "=1", 1, strings.Repeat("n", 253) + "…"},
		{"a name that is not UTF-8", strings.Repeat("%80", 300) + "=1", 1, "\uFFFD"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			_, err := things().Check(request(t, listRoute, "/api/v0/workspaces/acme/things?"+tt.query, map[string]string{"slug": "acme"}))

			var e *Error
			if !errors.As(err, &e) || len(e.Fields) != tt.fields || e.Fields[0].ProblemField() != tt.first {
				t.Fatalf("Check() = %s, want %d fields, the first %q", refusal(t, err), tt.fields, tt.first)
			}
			for _, f := range e.Fields {
				if name := f.ProblemField(); len(name) > 256 || !utf8.ValidString(name) {
					t.Errorf("a field of %d bytes: %q", len(name), name)
				}
			}
		})
	}
}

// Each problem says what is wrong with the parameter, for a person.
func TestTheProblemsSayWhy(t *testing.T) {
	_, err := things().Check(request(t, listRoute, "/api/v0/workspaces/acme/things?archived=1&kind=a&kind=b&page=2", map[string]string{"slug": "acme"}))
	var e *Error
	if !errors.As(err, &e) {
		t.Fatalf("Check() = %v, want an *Error", err)
	}
	var got []string
	for _, f := range e.ProblemFields() {
		got = append(got, f.Error())
	}
	want := []string{"must be true or false", "must be given once", "is not a parameter of this operation"}
	if !slices.Equal(got, want) || e.Error() != "The request has invalid values." {
		t.Errorf("messages = %q under %q, want %q", got, e.Error(), want)
	}
	for _, tt := range []struct{ target, slug, detail string }{
		{"/api/v0/workspaces/acme/things?a;b", "acme", "The request query could not be decoded."},
		{"/api/v0/workspaces/%00/things?a;b", "\x00", "The request parameters do not match the API description."},
	} {
		if _, err := things().Check(request(t, listRoute, tt.target, map[string]string{"slug": tt.slug})); err == nil || err.Error() != tt.detail {
			t.Errorf("Check(%s) = %v, want %q", tt.target, err, tt.detail)
		}
	}
}
