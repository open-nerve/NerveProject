package content

import (
	"fmt"
	"runtime"
	"strings"
	"testing"
	"time"
)

// Cleaning costs about the length of a body, whatever is in it: a body four
// times as long allocates about four times as much. A tree of the body would
// hold every formatting element left open in every block after it, and cost
// the square of the length: of the first body below, 20,000 characters, it
// took hundreds of megabytes. Not parallel: TotalAlloc counts the whole
// process.
func TestCleanCostsAboutTheBody(t *testing.T) {
	repeat := func(piece string) func(int) string {
		return func(n int) string { return strings.Repeat(piece, n/len(piece)) }
	}
	// each repeats a piece with a number of its own in place of #.
	each := func(piece string) func(int) string {
		return func(n int) string {
			var b strings.Builder
			for i := 0; b.Len() < n; i++ {
				b.WriteString(strings.ReplaceAll(piece, "#", fmt.Sprint(i)))
			}
			return b.String()
		}
	}
	for _, tc := range []struct {
		name string
		body func(int) string
	}{
		{"formatting left open before many paragraphs", func(n int) string { return "<p>" + each(`<b id="#">`)(n/5) + repeat("<p>x")(4*n/5) }},
		{"formatting left open in every paragraph", each(`<p><b id="#"><i id="#">x`)},
		{"formatting left out, then its end tags", func(n int) string { return repeat("<u>")(3*n/7) + repeat("</u>")(4*n/7) }},
		{"end tags across every block", func(n int) string { return "<b>" + repeat("<div>")(5*n/9) + repeat("</b>")(4*n/9) }},
		{"end tags of nothing open", repeat("</b></div>")},
		{"elements nested as deep as the body is long", func(n int) string { return repeat("<div>")(5*n/11) + repeat("</div>")(6*n/11) }},
		{"links without an address", repeat("<a>")},
		{"a link through half of the body", func(n int) string {
			return `<a href="/` + repeat("a")(n/2) + `">` + repeat("<p>x</p>")(n/2) + "</a>"
		}},
		{"links in a cell of a table in a link", func(n int) string {
			return `<a href="/x"><table><tr><td>` + repeat(`x<a href="/y">y</a>`)(n) + "</td></tr></table></a>"
		}},
		{"links that are repeated past the limit", repeat(`<a href="/` + strings.Repeat("a", 800) + `">` + strings.Repeat("x<hr>", 90) + "</a>")},
		{"tables in cells of tables", repeat("<table><tr><td>")},
		{"cells that reach down, each to a row of its own", func(n int) string { return "<table>" + each(`<tr><td rowspan="#">x`)(n) }},
		{"a table that ends before every row", func(n int) string {
			return `<table><tr>` + strings.Repeat(`<td colspan="100">`, 10) + strings.Repeat("<tr>", 100) + repeat("<tr><td>x<td>y")(n)
		}},
		{"images without a source", repeat(`<image-component src="javascript:x">`)},
		{"mentions", repeat(`<mention-component entity_name="user_mention" entity_identifier="11111111-1111-4111-8111-111111111111"/>`)},
		{"attributes", func(n int) string { return "<p" + each(` a#="x"`)(n) + ">x</p>" }},
		{"a style of brackets", func(n int) string { return `<p style="color:` + repeat("(")(n) + `">x</p>` }},
		{"a style of escapes", func(n int) string { return `<p style="color:` + repeat(`\61 `)(n) + `">x</p>` }},
		{"a style of comments", func(n int) string { return `<p style="color:` + repeat("/*")(n) + `">x</p>` }},
		{"a style of declarations", func(n int) string { return `<p style="` + repeat("color:red;")(n) + `">x</p>` }},
		{"characters to escape", repeat("&<")},
		{"words", repeat("x ")},
	} {
		sanitizer := NewSanitizer()
		cost := func(n int) (uint64, time.Duration) {
			body := tc.body(n)
			sanitizer.Clean(body)
			runtime.GC()
			var before, after runtime.MemStats
			runtime.ReadMemStats(&before)
			start := time.Now()
			sanitizer.Clean(body)
			took := time.Since(start)
			runtime.ReadMemStats(&after)
			return after.TotalAlloc - before.TotalAlloc, took
		}
		short, _ := cost(5000)
		long, took := cost(20000)
		if long > 6*short {
			t.Errorf("%s: 5,000 characters allocated %d KiB and 20,000 allocated %d KiB, want about four times as much", tc.name, short>>10, long>>10)
		}
		t.Logf("%s: %d KiB, then %d KiB in %v", tc.name, short>>10, long>>10, took.Round(100*time.Microsecond))
	}
}
