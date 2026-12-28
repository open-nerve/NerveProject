package linkpreview

import (
	"fmt"
	"runtime"
	"strings"
	"testing"
	"time"
)

// Reading a page costs about its length, whatever is in it, for anyone may
// have written it: a page four times as long allocates about four times as
// much. A tree of the page would hold every formatting element left open in
// every block after it: of the first page below, 20,000 characters, it took
// hundreds of megabytes. Not parallel: TotalAlloc counts the whole process.
func TestPageMetadataCostsAboutThePage(t *testing.T) {
	repeat := func(piece string) func(int) string {
		return func(n int) string { return strings.Repeat(piece, n/len(piece)) }
	}
	for _, tc := range []struct {
		name string
		page func(int) string
	}{
		{"formatting left open before many paragraphs", func(n int) string {
			var open strings.Builder
			for i := 0; open.Len() < n/5; i++ {
				fmt.Fprintf(&open, `<b id="%d">`, i)
			}
			return "<p>" + open.String() + repeat("<p>x")(4*n/5)
		}},
		{"elements nested as deep as the page is long", repeat("<div>")},
		{"titles", repeat("<title>x</title>")},
		{"a title that never ends", func(n int) string { return "<title>" + repeat("x&amp;")(n) }},
		{"icons", repeat(`<link rel="icon icon icon" href="/x">`)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			cost := func(n int) (uint64, time.Duration) {
				page := []byte(tc.page(n))
				pageMetadata(page, "text/html")
				runtime.GC()
				var before, after runtime.MemStats
				runtime.ReadMemStats(&before)
				start := time.Now()
				pageMetadata(page, "text/html")
				took := time.Since(start)
				runtime.ReadMemStats(&after)
				return after.TotalAlloc - before.TotalAlloc, took
			}
			short, _ := cost(5000)
			long, took := cost(20000)
			if long > 6*short {
				t.Errorf("5,000 characters allocated %d KiB and 20,000 allocated %d KiB, want about four times as much", short>>10, long>>10)
			}
			t.Logf("%s: %d KiB, then %d KiB in %v", tc.name, short>>10, long>>10, took.Round(100*time.Microsecond))
		})
	}
}
