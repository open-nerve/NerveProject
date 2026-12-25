package content

import (
	"fmt"
	"html"
	"strings"
	"testing"
)

// styled is a start tag with a style, or without one when it is empty.
func styled(tag, style string) string {
	if style == "" {
		return "<" + tag + ` title="t">`
	}
	return "<" + tag + ` title="t" style="` + html.EscapeString(style) + `">`
}

// The styles that the editor writes, and the widths that others give a table,
// stay as they are written, but for a semicolon at the end.
func TestStylesKept(t *testing.T) {
	const everyTag = blockTags + " " + inlineTags
	for _, tc := range []struct{ tags, style string }{
		{everyTag, "text-align: left"},
		{everyTag, "text-align: center"},
		{everyTag, "text-align: right"},
		{everyTag, "text-align: justify"},
		{everyTag, "color: red"},
		{everyTag, "background-color: rgb(171, 205, 239)"},
		{everyTag, "color: rgb(18, 52, 86); background-color: rgba(171, 205, 239, 0.5)"},
		{everyTag, "background-color: rgb(255, 255, 255); color: rgb(17, 17, 17); text-align: center"},
		{"span", "color: #123; background-color: #ABCDEF"},
		{"span", "color: #12345678; background-color: #1234"},
		{"span", "color: hsl(210 50% 40% / 30%); background-color: hsla(210, 50%, 40%, 0.3)"},
		{"span", "color: inherit; background-color: transparent"},
		{"span", "color: red; color: blue"}, // CSS goes by the last
		{"table col td th", "width: 120px"},
		{"table col td th", "min-width: 33.5%"},
		{"table col td th", "min-width: 25px; width: auto"},
	} {
		for _, tag := range strings.Fields(tc.tags) {
			for _, end := range []string{"", ";", " ; "} {
				if got, want := NewSanitizer().Clean(styled(tag, tc.style+end)).HTML, styled(tag, tc.style); got != want {
					t.Errorf("got %s want %s", got, want)
				}
			}
		}
	}
}

// Any other declaration is left out, and those around it stay.
func TestStylesLeftOut(t *testing.T) {
	for _, tc := range []struct{ name, style, want string }{
		{"another property", "position: fixed", ""},
		{"another value", "text-align: start", ""},
		{"more after a value", "text-align: left top; color: red none; background-color: #fff none; width: 10px 0; min-width: 10px 0", ""},
		{"more before a value", "text-align: top left; color: none red; background-color: none #fff; width: 0 10px; min-width: 0 10px", ""},
		{"an address", "background-color: url(https://example.test/a)", ""},
		{"an address with a semicolon", "background-color: url(data:image/png;base64,x)", ""},
		{"an expression", "color: expression(alert(1))", ""},
		{"a variable", "color: var(--x)", ""},
		{"a comment before", "/* x */ color: red", ""},
		{"a comment after", "color: red /* x */", ""},
		{"an escape in the value", `color: \72 ed`, ""},
		{"an escape in the property", `\63 olor: red`, ""},
		{"important", "color: red !important", ""},
		{"a browser's own property", "-webkit-text-align: left; -moz-color: red", ""},
		{"a string", `font-family: "x"`, ""},
		{"a string without an end", `font-family: "x`, ""},
		{"braces", "{color: red}", ""},
		{"a line break inside a value", "color: rgb(1,\n2, 3)", ""},
		{"two colons", "color: red: blue", ""},
		{"no value", "color:", ""},
		{"no property", ": red", ""},
		{"no colon", "color", ""},
		{"nothing", " ;; ; ", ""},
		{"nothing at all", "", ""},
		{"capitals and white space", "\n COLOR :  Red ;Background-Color:\t#FFF", "color: Red; background-color: #FFF"},
	} {
		if got, want := NewSanitizer().Clean(styled("td", tc.style)).HTML, styled("td", tc.want); got != want {
			t.Errorf("%s: got %s want %s", tc.name, got, want)
		}
		around := "text-align: left;" + tc.style + ";text-align: center"
		want := "text-align: left; text-align: center"
		if tc.want != "" {
			want = fmt.Sprintf("text-align: left; %s; text-align: center", tc.want)
		}
		if got := NewSanitizer().Clean(styled("td", around)).HTML; got != styled("td", want) {
			t.Errorf("%s, among others: got %s want %s", tc.name, got, styled("td", want))
		}
	}
	for _, tag := range strings.Fields(blockTags + " " + inlineTags) {
		switch tag {
		case "table", "col", "td", "th":
			continue // These have a width: above.
		}
		if got, want := NewSanitizer().Clean(styled(tag, "width: 10px; color: red; min-width: 10px")).HTML, styled(tag, "color: red"); got != want {
			t.Errorf("a width: got %s want %s", got, want)
		}
	}
}
