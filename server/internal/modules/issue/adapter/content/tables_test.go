package content

import (
	"fmt"
	"maps"
	"math/rand/v2"
	"slices"
	"strconv"
	"strings"
	"testing"

	"golang.org/x/net/html"
)

// Tables that people make are kept as they are, whatever cells they merge or
// lack.
func TestTablesKept(t *testing.T) {
	cell := func(columns, rows int) string {
		return fmt.Sprintf(`<td colspan="%d" rowspan="%d" colwidth="150"><p>x</p></td>`, columns, rows)
	}
	row := func(cells ...string) string { return "<tr>" + strings.Join(cells, "") + "</tr>" }
	one := cell(1, 1)
	for _, tc := range []struct{ name, rows string }{
		{"a cell in each place", strings.Repeat(row(one, one, one), 3)},
		{"rows that lack cells", row(one, one, one) + row(one) + row() + row(one, one)},
		{"merged cells", row(cell(2, 1), cell(1, 3)) + row(one, one) + row(cell(2, 1)) + row(cell(3, 1))},
		{"a thousand columns", strings.Repeat(row(strings.Repeat(cell(100, 1), 10)), 3)},
		{"two thousand rows, every other one with half of its cells", strings.Repeat(row(strings.Repeat(one, 12))+row(strings.Repeat(one, 6)), 1000)},
		{"more cells in a row than it may span columns", row(strings.Repeat(one, 1200))},
		{"as many cells as a body has room for", strings.Repeat("<tr>"+strings.Repeat("<td>", 330), 330)},
	} {
		body := `<table class="t"><tbody>` + tc.rows + `</tbody></table>`
		if got := NewSanitizer().Clean(body).HTML; got != body {
			t.Errorf("%s: %d bytes became %d, want them as they were", tc.name, len(body), len(got))
		}
	}
	for _, body := range []string{
		`<table><caption>c</caption><colgroup><col><col></colgroup><thead><tr><th>h</th></tr></thead><tbody><tr><td>x</td></tr></tbody><tbody><tr><td>y</td></tr></tbody></table>`,
		`<table><caption>c<colgroup><col><col><thead><tr><th>h<tbody><tr><td>x<table><tr><td>z</table><td>y</table>`,
		`<table><col><col><tr><td>x</tr><tr><td>y</tr></table>`,
		`<table><caption>` + strings.Repeat(`<b>c</b> `, 200) + `<tr>` + strings.Repeat(`<td>x`, 1000) + `</table>`,
	} {
		if got := NewSanitizer().Clean(body).HTML; got != body {
			t.Errorf("got %s, want %s", got, body)
		}
	}
}

// HTML's parser ignores the end tag of a part that is not open in the
// innermost table. Firefox may take it for that of a table around it, and
// would put in one table what is counted in another.
func TestEndTagsOfPartsThatAreNotOpen(t *testing.T) {
	for _, tc := range [][2]string{
		{`<table><tr><td><table><thead></tbody><tr><td>x</table></table>`, `<table><tr><td><table><thead><tr><td>x</table></table>`},
		{`<table><thead><tr><td><table><tbody></thead><tr></td><td>x</th></caption></colgroup></table></table>`, `<table><thead><tr><td><table><tbody><tr><td>x</table></table>`},
		{`<table><caption>x</td></tr></tbody>y</caption></caption><tr></tr></tr></table>`, `<table><caption>xy</caption><tr></tr></table>`},
	} {
		once := NewSanitizer().Clean(tc[0])
		if once.HTML != tc[1] {
			t.Errorf("got %s, want %s", once.HTML, tc[1])
		}
		if twice := NewSanitizer().Clean(once.HTML); twice.HTML != once.HTML || twice.Text != once.Text {
			t.Errorf("%s: cleaning again changed it", tc[0])
		}
	}
}

// The editor makes columns, and counts rows, up to the number it is given,
// however large. It takes some spellings for a number that are none here, and
// others for a text that it then reckons with.
func TestSpansThatAreNone(t *testing.T) {
	for attribute, most := range map[string]int{"colspan": 100, "rowspan": 65534} {
		body := func(value any) string {
			return fmt.Sprintf(`<table><tr><td title="t" %s="%v">x</td></tr></table>`, attribute, value)
		}
		for _, number := range []int{1, 2, most} {
			if got := NewSanitizer().Clean(body(number)).HTML; got != body(number) {
				t.Errorf("got %s, want %s", got, body(number))
			}
		}
		for _, none := range []any{most + 1, 1000000000, 0, -1, 2.5, "1e9", " 2", "2 ", "two", "", "99999999999999999999"} {
			if got, want := NewSanitizer().Clean(body(none)).HTML, `<table><tr><td title="t">x</td></tr></table>`; got != want {
				t.Errorf("got %s, want %s", got, want)
			}
		}
	}
}

// The cells of a row span a thousand columns at most, together with those of
// rows above that reach down to it: one that would make them more spans one,
// and only its own row.
func TestColumnsOfARow(t *testing.T) {
	const (
		wide  = `<td colspan="100">x</td>`
		deep  = `<td colspan="100" rowspan="3">x</td>`
		one   = `<td>x</td>`
		start = `<table><tr>`
	)
	ten := strings.Repeat(wide, 10)
	for _, tc := range []struct{ name, input, want string }{
		{"past a thousand", start + ten + wide + one + deep + `<td rowspan="2">x</td></tr></table>`, start + ten + one + one + one + one + `</tr></table>`},
		{"one that fits after one that does not", start + ten[len(wide):] + `<td colspan="60">x</td>` + wide + `<td colspan="39">x</td><td colspan="2">x</td></tr></table>`,
			start + ten[len(wide):] + `<td colspan="60">x</td>` + one + `<td colspan="39">x</td>` + one + `</tr></table>`},
		{"each row by itself", start + ten + `</tr><tr>` + ten + wide + `</tr></table>`, start + ten + `</tr><tr>` + ten + one + `</tr></table>`},
		{"cells that reach down", start + strings.Repeat(deep, 10) + strings.Repeat(`</tr><tr>`+wide, 3) + `</tr></table>`,
			start + strings.Repeat(deep, 10) + strings.Repeat(`</tr><tr>`+one, 2) + `</tr><tr>` + wide + `</tr></table>`},
		{"cells that reach down from different rows", start + deep + `</tr><tr>` + strings.Repeat(deep, 9) + strings.Repeat(`</tr><tr>`+wide+wide, 3) + `</tr></table>`,
			start + deep + `</tr><tr>` + strings.Repeat(deep, 9) + `</tr><tr>` + one + one + `</tr><tr>` + wide + one + `</tr><tr>` + wide + wide + `</tr></table>`},
		{"a table in a cell is one of its own", start + ten[len(wide):] + `<td>` + start + ten + wide + `</tr></table></td>` + wide + `</tr></table>`,
			start + ten[len(wide):] + `<td>` + start + ten + one + `</tr></table></td>` + one + `</tr></table>`},
		{"what a cell in a cell ends", start + ten + `<td><table><tr></table></tr>` + wide + `</table>`, start + ten + `<td><table><tr></table></tr>` + wide + `</table>`},
	} {
		got := NewSanitizer().Clean(tc.input).HTML
		if got != tc.want {
			t.Errorf("%s:\ngot  %s\nwant %s", tc.name, got, tc.want)
		}
	}
}

// HTML lets a cell lie over one that reaches down from a row above. The editor
// does not: for each place that both take, it puts more cells in every row that
// the upper one spans, and made gigabytes of a few thousand characters. One that
// would lie over another spans one column, and only its own row.
func TestCellsThatOverlap(t *testing.T) {
	comb := `<table><tr>` + strings.Repeat(`<td>a<td rowspan="41">b`, 10) + `<tr>#` + strings.Repeat(`<tr>`, 39) + `</table>`
	for _, tc := range []struct{ name, body, input, want string }{
		{"over every other column", comb, `<td colspan="20" rowspan="41">c`, `<td>c`},
		{"over one, each after another", comb, strings.Repeat(`<td title="t" colspan="2">c`, 10), strings.Repeat(`<td title="t">c`, 10)},
		{"wider than the gap", `<table><tr><td rowspan="2">a<td>b<td>c<td rowspan="2">d<td>e<tr>#</table>`, `<td colspan="3">f<td>g`, `<td>f<td>g`},
		{"wider than what is left of the gap", `<table><tr><td>a<td>b<td>c<td rowspan="2">d<td>e<tr>#</table>`, `<td>f<td colspan="3">g`, `<td>f<td>g`},
		{"from a row further up", `<table><tr><td>a<td>b<td rowspan="4">c<tr><td>d<tr><td>e<tr>#</table>`, `<td colspan="3">f`, `<td>f`},
		{"as wide as the gap", `<table><tr><td rowspan="2">a<td>b<td>c<td rowspan="2">d<td>e<td>f<tr>#</table>`, `<td colspan="2">g<td colspan="2">h`, ""},
		{"after the places of others", `<table><tr><td>a<td rowspan="2">b<td>c<td>d<tr>#</table>`, `<td>e<td colspan="2" rowspan="2">f`, ""},
		{"where none reaches any more", `<table><tr><td>a<td rowspan="2">b<tr><td>c<tr>#</table>`, `<td colspan="2">d`, ""},
		{"in a table of its own", `<table><tr><td>a<td rowspan="3">b<tr><td>#</table>`, `<table><tr><td colspan="2">c</table>`, ""},
	} {
		if tc.want == "" {
			tc.want = tc.input
		}
		body := func(cells string) string { return strings.Replace(tc.body, "#", cells, 1) }
		got := NewSanitizer().Clean(body(tc.input)).HTML
		if got != body(tc.want) {
			t.Errorf("%s:\ngot  %s\nwant %s", tc.name, got, body(tc.want))
		}
	}
}

// The editor makes a rectangle of a table: it keeps a place for each column
// of each row once it opens one, and puts a cell in each empty place as soon
// as the table is edited. Where the tables of a body would have a hundred
// thousand more places than cells, the table ends, and another goes on.
func TestTablesThatLackTooManyCells(t *testing.T) {
	const cut = `</table><table>`
	long := `<tr>` + strings.Repeat(`<td>x`, 1000)
	rows := func(n int, row string) string { return strings.Repeat(row, n) }
	for _, tc := range []struct{ name, input, want string }{
		{"rows without cells", `<table>` + long + rows(250, `<tr>`) + `</table>`, `<table>` + long + rows(100, `<tr>`) + cut + rows(150, `<tr>`) + `</table>`},
		{"rows of one cell", `<table>` + long + rows(250, `<tr><td>y`) + `</table>`, `<table>` + long + rows(100, `<tr><td>y`) + cut + rows(150, `<tr><td>y`) + `</table>`},
		{"a row longer than many before it", `<table>` + rows(40000, `<tr><td>x`) + `<tr><td>1<td>2<td>3<td>4<td>5</table>`,
			`<table>` + rows(40000, `<tr><td>x`) + `<tr><td>1<td>2<td>3` + cut + `<td>4<td>5</table>`},
		{"cells that span the places", `<table><tr>` + rows(10, `<td colspan="100" rowspan="65534">x`) + rows(250, `<tr>`) + `</table>`,
			`<table><tr>` + rows(10, `<td colspan="100" rowspan="65534">x`) + rows(99, `<tr>`) + cut + rows(151, `<tr>`) + `</table>`},
		{"a caption after a row, where HTML has none: it is the first of a table", `<table><thead>` + long + `<caption>c</caption><tr><td>x</table>`, `<table><thead>` + long + cut + `<caption>c</caption><tr><td>x</table>`},
		{"blocks in a caption, each of them a row to the editor", `<table><caption>c` + rows(300, `<div>y</div>`) + `</caption>` + long + `</table>`,
			`<table><caption>c` + rows(300, `<div>y</div>`) + `</caption>` + long[:len(`<tr>`)+333*len(`<td>x`)] + cut + long[len(`<tr>`)+333*len(`<td>x`):] + `</table>`},
		{"blocks that the browser moves there, out of a table", `<table><caption><table>` + rows(300, `<div>y</div>`) + `</table></caption>` + long + `</table>`,
			`<table><caption><table>` + rows(300, `<div>y</div>`) + `</table></caption>` + long[:len(`<tr>`)+333*len(`<td>x`)] + cut + long[len(`<tr>`)+333*len(`<td>x`):] + `</table>`},
		{"a head, which goes on as one", `<table><thead>` + long + rows(250, `<tr><th>y`) + `</thead><tr><td>z</table>`,
			`<table><thead>` + long + rows(100, `<tr><th>y`) + cut + `<thead>` + rows(150, `<tr><th>y`) + `</thead><tr><td>z</table>`},
		{"tables one after another", rows(3, `<table>`+long+rows(40, `<tr>`)+`</table>`),
			rows(2, `<table>`+long+rows(40, `<tr>`)+`</table>`) + `<table>` + long + rows(20, `<tr>`) + cut + rows(20, `<tr>`) + `</table>`},
		{"no place more: each row is a table, and each cell spans one", `<table>` + long + rows(100, `<tr>`) + `</table><table><tr><td>a<td colspan="2">b<tr><td>c<td>d</table>`,
			`<table>` + long + rows(100, `<tr>`) + `</table><table><tr><td>a<td>b` + cut + `<tr><td>c<td>d</table>`},
		{"a table in a cell, and the one around it goes on", `<table><tr><td>a<table>` + long + rows(250, `<tr>`) + `</table>b<td>c</table>`,
			`<table><tr><td>a<table>` + long + rows(100, `<tr>`) + cut + rows(150, `<tr>`) + `</table>b<td>c</table>`},
	} {
		once := NewSanitizer().Clean(tc.input)
		if once.HTML != tc.want {
			t.Errorf("%s: %d bytes became %d, want %d", tc.name, len(tc.input), len(once.HTML), len(tc.want))
		}
		if twice := NewSanitizer().Clean(once.HTML); twice.HTML != once.HTML || twice.Text != once.Text {
			t.Errorf("%s: cleaning again changed it", tc.name)
		}
	}
}

// Where a cell reaches down into another row, the editor goes through all rows
// above each row as soon as it opens the table: fifty thousand rows took it ten
// seconds. From five thousand rows on, a table that lacks a cell or merges some
// ends at the next row, and another goes on. One with a cell in each place may
// be of any length.
func TestLongTables(t *testing.T) {
	const cut = `</table><table>`
	rows := func(n int, row string) string { return strings.Repeat(row, n) }
	for _, tc := range []struct{ name, input, want string }{
		{"each row lacks a cell", `<table><tr><td>x<td>x` + rows(16000, `<tr><td>y`) + `</table>`,
			`<table><tr><td>x<td>x` + rows(4999, `<tr><td>y`) + cut + rows(11001, `<tr><td>y`) + `</table>`},
		{"one cell reaches down", `<table><tr><td rowspan="2">x` + rows(50000, `<tr><td>y`) + `</table>`,
			`<table><tr><td rowspan="2">x` + rows(4999, `<tr><td>y`) + cut + rows(45001, `<tr><td>y`) + `</table>`},
		{"one cell spans columns", `<table><tr><td colspan="2">x` + rows(5000, `<tr><td>y<td>y`) + `</table>`,
			`<table><tr><td colspan="2">x` + rows(4999, `<tr><td>y<td>y`) + cut + `<tr><td>y<td>y</table>`},
		{"five thousand rows", `<table><tr><td>x<td>x` + rows(4999, `<tr><td>y`) + `</table>`, ""},
		{"a cell in each place", `<table>` + rows(20000, `<tr><td>x<td>x`) + `</table>`, ""},
		{"a late row that lacks a cell", `<table>` + rows(6000, `<tr><td>x<td>x`) + `<tr><td>y` + rows(2, `<tr><td>z<td>z`) + `</table>`,
			`<table>` + rows(6000, `<tr><td>x<td>x`) + `<tr><td>y` + cut + rows(2, `<tr><td>z<td>z`) + `</table>`},
		{"rows without a tag of their own", `<table><tbody><td rowspan="2">x` + rows(5000, `</tr><td>y`) + `</table>`,
			`<table><tbody><td rowspan="2">x` + rows(4999, `</tr><td>y`) + `</tr>` + cut + `<td>y</table>`},
		{"a head, which goes on as one", `<table><thead><tr><th>x<th>x` + rows(5001, `<tr><th>y`) + `</thead><tr><td>z</table>`,
			`<table><thead><tr><th>x<th>x` + rows(4999, `<tr><th>y`) + cut + `<thead>` + rows(2, `<tr><th>y`) + `</thead><tr><td>z</table>`},
		{"tables of three thousand rows each", rows(3, `<table><tr><td rowspan="2">x`+rows(3000, `<tr><td>y`)+`</table>`), ""},
		{"a table in a cell, and the one around it goes on", `<table><tr><td rowspan="2">a<td><table><tr><td rowspan="2">x` + rows(5000, `<tr><td>y`) + `</table>b<tr><td>c</table>`,
			`<table><tr><td rowspan="2">a<td><table><tr><td rowspan="2">x` + rows(4999, `<tr><td>y`) + cut + `<tr><td>y</table>b<tr><td>c</table>`},
	} {
		if tc.want == "" {
			tc.want = tc.input
		}
		once := NewSanitizer().Clean(tc.input)
		if once.HTML != tc.want {
			t.Errorf("%s: %d bytes became %d, want %d", tc.name, len(tc.input), len(once.HTML), len(tc.want))
		}
		if twice := NewSanitizer().Clean(once.HTML); twice.HTML != once.HTML || twice.Text != once.Text {
			t.Errorf("%s: cleaning again changed it", tc.name)
		}
	}
}

// grid is a table as the editor sees it: every row in it, a caption that has
// content as one, and as many columns as the row that has most, with those
// that cells of rows above reach down into.
type grid struct {
	rows, columns, cells int
	above                int // how many cells lack in the rows above the last
}

// grids are the tables of a body, read from the tree that a browser makes of
// it. No two cells of one may take the same place.
func grids(t *testing.T, body string) (all []grid) {
	t.Helper()
	span := func(cell *html.Node, name string) int {
		if n, err := strconv.Atoi(attribute(html.Token{Attr: cell.Attr}, name)); err == nil {
			return n
		}
		return 1
	}
	for table := range parsed(t, body).Descendants() {
		if table.Type != html.ElementNode || table.Data != "table" {
			continue
		}
		var rows [][]*html.Node // the cells of each
		for part := range table.ChildNodes() {
			if part.Data == "caption" && part.FirstChild != nil {
				rows = append(rows, []*html.Node{part})
			}
			for row := range part.ChildNodes() {
				if part.Data != "caption" && row.Data == "tr" {
					rows = append(rows, slices.Collect(row.ChildNodes()))
				}
			}
		}
		grid, columns := grid{rows: len(rows)}, make([]int, len(rows))
		taken := map[[2]int]bool{} // the places that cells of the rows above reach down into
		for i, row := range rows {
			grid.above = i*grid.columns - grid.cells
			at := 0
			for _, cell := range row {
				grid.cells++
				for taken[[2]int{i, at}] {
					at++
				}
				for down := i; down < min(i+span(cell, "rowspan"), len(rows)); down++ {
					columns[down] += span(cell, "colspan")
					for column := at; column < at+span(cell, "colspan"); column++ {
						place := [2]int{down, column}
						if taken[place] {
							t.Errorf("two cells take the place %d of row %d", column, down)
						}
						if down > i {
							taken[place] = true
						}
					}
				}
				at += span(cell, "colspan")
			}
			grid.columns = max(grid.columns, columns[i])
			if spanned := columns[i] - len(row); spanned > 1000 {
				t.Errorf("a row spans %d columns more than it has cells, want at most a thousand", spanned)
			}
		}
		all = append(all, grid)
	}
	return all
}

func parsed(t *testing.T, body string) *html.Node {
	t.Helper()
	root, err := html.Parse(strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	return root
}

// lacking is how many places more than cells the tables of a body have.
func lacking(t *testing.T, body string) (n int) {
	t.Helper()
	for _, table := range grids(t, body) {
		n += table.rows*table.columns - table.cells
	}
	return n
}

// The longest bodies would have a hundred million places in one table that
// has a thousand cells in its first row only, and millions in tables of a row
// each.
func TestTablesOfTheLongestBody(t *testing.T) {
	for _, tc := range []struct {
		body   string
		before int
	}{
		{`<table><tr>` + strings.Repeat(`<td>x`, 1000) + strings.Repeat(`<tr>`, 100000) + `</table>`, 100000000},
		{strings.Repeat(`<table><tr>`+strings.Repeat(`<td colspan="100">`, 10)+`</table>`, 2500), 2475000},
	} {
		if got := lacking(t, tc.body); got != tc.before {
			t.Errorf("%d cells lack before cleaning, want %d", got, tc.before)
		}
		if got := lacking(t, NewSanitizer().Clean(tc.body).HTML); got > 100000 {
			t.Errorf("%d cells lack, want at most a hundred thousand", got)
		}
	}
}

// randomTables is a body of n pieces, mostly parts of tables, in no order and
// often without an end; each cell has an id and each text is a number of its
// own. The first table leaves the others few cells that they may lack.
// It has captions or th, not both: one ends the other, but not to Go's parser.
func randomTables(r *rand.Rand, n int) string {
	pieces := strings.Fields(`<table> <table> </table> </table> <tr> <tr> <tr> </tr> <td> <td> <td> <td/colspan="2"> <td/colspan="100"> <td/rowspan="2"> <td/colspan="90"/rowspan="3">
		<td/rowspan="9999"> </td> <thead> </thead> <tbody> </tbody> <col> <colgroup> </colgroup> <p> </p> <div> </div> <li> <b> </b> <a/href="/x"> </a> <br> x x x`)
	pieces = append(pieces, [][]string{{"<th>", "</th>"}, {"<caption>", "</caption>"}}[r.IntN(2)]...)
	r.Shuffle(len(pieces), func(i, j int) { pieces[i], pieces[j] = pieces[j], pieces[i] })
	pieces = append(pieces[:6+r.IntN(len(pieces)-6)], "<table>", "<tr>", "<td>", "<td>", "x")
	var body strings.Builder
	body.WriteString(`<table><tr>` + strings.Repeat(`<td colspan="100">`, 10) + strings.Repeat(`<tr>`, 99) + strings.Repeat(`<td>`, r.IntN(200)) + `</table>`)
	for i := range n {
		switch piece := pieces[r.IntN(len(pieces))]; {
		case piece == "x":
			fmt.Fprintf(&body, " %d ", i)
		case strings.HasPrefix(piece, "<td") || piece == "<th>":
			fmt.Fprintf(&body, `%s/id="%d">`, strings.TrimSuffix(piece, ">"), i)
		default:
			body.WriteString(piece)
		}
	}
	return body.String()
}

// contents is each cell and each text of a body, by the cell that it is in.
func contents(t *testing.T, body string) map[string]string {
	t.Helper()
	in := map[string]string{}
	var read func(node *html.Node, cell string)
	read = func(node *html.Node, cell string) {
		switch {
		case node.Type == html.TextNode:
			for _, word := range strings.Fields(node.Data) {
				in["text "+word] = cell
			}
		case node.Data == "td" || node.Data == "th":
			id := "cell " + attribute(html.Token{Attr: node.Attr}, "id")
			in[id], cell = cell, id
		case node.Data == "caption":
			cell = "a caption in " + cell
		}
		for child := range node.ChildNodes() {
			read(child, cell)
		}
	}
	read(parsed(t, body), "")
	return in
}

// Whatever comes in a table of some five thousand rows, whole or not, none of
// more rows lacks a cell above its last, and every cell and text is where it
// was. And cleaning again changes nothing.
func TestRandomLongTables(t *testing.T) {
	sanitizer, r := NewSanitizer(), rand.New(rand.NewPCG(7, 8))
	end := func(body string) string { return body[max(0, len(body)-2000):] }
	cut, long := 0, 0
	for i := range 80 {
		body := randomTables(r, 20+r.IntN(80))
		first := []string{"", "", `<tr><td>`, `<tr><td colspan="2">`, `<tr><td rowspan="2"><td>`}[r.IntN(5)]
		body = `<table>` + first + strings.Repeat(`<tr><td><td>`, 4985+r.IntN(30)) + body[strings.Index(body, "</table>")+len("</table>"):]
		once := sanitizer.Clean(body)
		for _, table := range grids(t, once.HTML) {
			if table.rows > 5000 && table.above > 0 {
				t.Fatalf("body %d: a table of %d rows lacks %d cells above its last row\nbody  %q\nclean %q", i, table.rows, table.above, end(body), end(once.HTML))
			}
			if table.rows > 5000 {
				long++
			}
		}
		if got, want := contents(t, once.HTML), contents(t, body); !maps.Equal(got, want) {
			t.Fatalf("body %d: the cells and texts are not where they were\ngot   %v\nwant  %v\nbody  %q\nclean %q", i, got, want, end(body), end(once.HTML))
		}
		if twice := sanitizer.Clean(once.HTML); twice.HTML != once.HTML || twice.Text != once.Text {
			t.Fatalf("body %d: cleaning again changed it\nbody  %q\nonce  %q\ntwice %q", i, end(body), end(once.HTML), end(twice.HTML))
		}
		if strings.Count(once.HTML, "<table>") > strings.Count(body, "<table>") {
			cut++
		}
	}
	if cut < 20 || long < 10 {
		t.Errorf("a table was cut in %d bodies only, and %d were longer: this proves little", cut, long)
	}
}

// Whatever tables a body is made of, in the browser's reading of it they lack
// as many cells as counted, no more than they may, and every cell and text is
// where it was. And cleaning again changes nothing.
func TestRandomTables(t *testing.T) {
	sanitizer, r := NewSanitizer(), rand.New(rand.NewPCG(5, 6))
	cut := 0
	for i := range 2000 {
		body := randomTables(r, 1+r.IntN(80))
		once := sanitizer.Clean(body)
		read, tokenizer := newCleaned(), html.NewTokenizer(strings.NewReader(once.HTML))
		for tokenizer.Next() != html.ErrorToken {
			read.read(tokenizer.Token())
		}
		counted, caption := read.tables.lacking, strings.Contains(body, "<caption>") // Its blocks count as rows, even if it is empty.
		if got := lacking(t, once.HTML); got > 100000 || got > counted || got < counted && !caption {
			t.Fatalf("body %d: %d cells lack, %d are counted\nbody  %q\nclean %q", i, got, counted, body, once.HTML)
		}
		if got, want := contents(t, once.HTML), contents(t, body); !maps.Equal(got, want) {
			t.Fatalf("body %d: the cells and texts are not where they were\ngot   %v\nwant  %v\nbody  %q\nclean %q", i, got, want, body, once.HTML)
		}
		if twice := sanitizer.Clean(once.HTML); twice.HTML != once.HTML || twice.Text != once.Text {
			t.Fatalf("body %d: cleaning again changed it\nbody  %q\nonce  %q\ntwice %q", i, body, once.HTML, twice.HTML)
		}
		if strings.Count(once.HTML, "<table>") > strings.Count(body, "<table>") {
			cut++
		}
	}
	if cut < 500 {
		t.Errorf("a table was cut in %d bodies only: this proves little", cut)
	}
}
