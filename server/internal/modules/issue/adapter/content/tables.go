package content

import (
	"slices"
	"strconv"

	"golang.org/x/net/html"
)

// The editor makes a rectangle of a table. As soon as it opens one, it makes
// an element for each column and keeps a place for each column of each row;
// as soon as the table is edited, it puts a cell in each empty place. Without
// limits, a few characters could be gigabytes, and crash the browser.
const (
	// maxColspan is how many columns a cell may span.
	maxColspan = 100
	// maxRowspan is how many rows it may span: HTML's own limit, which the
	// editor does not keep to.
	maxRowspan = 65534
	// maxColumns is how many columns a row may have before each cell that is
	// still to come spans only one.
	maxColumns = 1000
	// maxLacking is how many cells the tables of a body may lack together, of
	// one for each place. One that a cell spans takes up as much as an empty
	// one.
	maxLacking = 100000
	// maxRows is how many rows a table may have before it ends at the next one
	// if it lacks a cell. Where a cell reaches down into another row, the
	// editor goes through all rows above each row as soon as it opens a table.
	maxRows = 5000
)

// span is how many columns or rows a cell spans, 0 for a value that is no
// number of them that it may span.
func span(value string, most int) int {
	n, err := strconv.Atoi(value)
	if err != nil || n < 1 || n > most {
		return 0
	}
	return n
}

// places are the parts of a table, by how deep in it they are. One that
// begins ends those open in its own place and deeper.
var places = map[string]int{"caption": 0, "col": 0, "colgroup": 0, "tbody": 0, "thead": 0, "tr": 1, "td": 2, "th": 2}

// tables follows the tables of a body as HTML's parser builds them, which
// opens and closes parts of them by itself.
type tables struct {
	open    []table // the innermost last
	lacking int     // how many cells all tables so far lack
}

// table is a table that is open.
type table struct {
	parts         [3]string // the parts open in it, by their places
	rows, columns int       // how many rows it has, and columns in the widest
	lacking       int       // how many cells it lacks
	row           int       // how many columns the last row has, with those that cells above reach down into
	at            int       // the column in that row where its next cell may begin
	reach         []int     // the last row that a cell reaches, by column
}

// inside reports whether a cell of the table or its caption is open.
func (t *table) inside() bool { return t.parts[0] == "caption" || t.parts[2] != "" }

// begin opens a part of the table, and one that has to be around it.
func (t *table) begin(name string, place int) {
	if place > 0 && t.parts[0] != "thead" {
		t.parts[0] = "tbody"
	}
	if name == "caption" || name == "tr" || place == 2 && t.parts[1] == "" {
		t.rows++ // To the editor, a caption is a row too.
		t.row, t.at = 0, 0
		for _, row := range t.reach {
			if row >= t.rows {
				t.row++
			}
		}
	}
	switch {
	case name == "col":
		name = "colgroup"
	case place == 2:
		t.parts[1] = "tr"
	}
	t.parts[place] = name
	clear(t.parts[place+1:])
}

// room moves on to the first free column of the last row, where its next cell
// goes, and reports whether that may span so many: no more than a row may have,
// and none that a cell above reaches down into. For each place that two cells
// took, the editor would put more cells in every row that the upper one spans.
func (t *table) room(columns int) bool {
	free := func(column int) bool { return column >= len(t.reach) || t.reach[column] < t.rows }
	for !free(t.at) {
		t.at++
	}
	for column := range columns {
		if !free(t.at + column) {
			return false
		}
	}
	return t.row+columns <= maxColumns
}

// start reads a start tag. A cell that has no room for what it spans loses
// it. It reports false, and reads nothing, where the open table has to end
// before the tag: with it too many cells would lack, or it begins a row too
// many, or it is a caption after a row, where HTML has none. In the first row
// of a table, any cell fits.
func (t *tables) start(token *html.Token) bool {
	name, n := token.Data, len(t.open)
	place, part := places[name]
	switch {
	case name == "table":
		if n > 0 && !t.open[n-1].inside() {
			t.end(name) // A table ends where another begins outside of its cells.
		}
		t.open = append(t.open, table{})
		return true
	case n == 0:
		return true // The parser ignores a part of a table outside of one.
	case !part:
		t.block(name)
		return true
	case name == "caption" && t.open[n-1].rows > 0:
		return false
	}
	last := &t.open[n-1]
	next := *last
	next.begin(name, place)
	cells, columns, rows := 0, 0, 0
	if next.inside() {
		cells, columns, rows = 1, max(1, span(attribute(*token, "colspan"), maxColspan)), max(1, span(attribute(*token, "rowspan"), maxRowspan))
	}
	fits := next.room(columns)
	tooWide := columns*rows > 1 && (!fits || next.rows == 1 && t.lacking+columns-1 > maxLacking)
	if tooWide {
		columns, rows = 1, 1
	}
	next.row += columns
	next.columns = max(next.columns, next.row)
	next.lacking += next.rows*next.columns - last.rows*last.columns - cells
	lacking := t.lacking + next.lacking - last.lacking
	if lacking > maxLacking || next.rows > max(last.rows, maxRows) && last.lacking > 0 {
		return false
	}
	if tooWide {
		token.Attr = slices.DeleteFunc(token.Attr, func(attr html.Attribute) bool { return attr.Key == "colspan" || attr.Key == "rowspan" })
	}
	if rows > 1 {
		if more := next.at + columns - len(next.reach); more > 0 {
			next.reach = append(next.reach, make([]int, more)...)
		}
		for column := range columns {
			next.reach[next.at+column] = next.rows + rows - 1
		}
	}
	next.at += columns
	*last, t.lacking = next, lacking
	return true
}

// block reads the start tag of an element that is no part of a table. The
// editor may make a row of each block in a caption, and of one that the
// browser moves there, out of a table in the caption. None of them lacks a
// cell yet: a caption comes first in its table.
func (t *tables) block(name string) {
	around := len(t.open) - 1
	if around > 0 && !t.open[around].inside() {
		around--
	}
	if separators[name] && t.open[around].parts[0] == "caption" {
		t.open[around].rows++
	}
}

// group is the part that the rows of the open table are in.
func (t *tables) group() string { return t.open[len(t.open)-1].parts[0] }

// end reads an end tag, and reports whether to keep it. HTML's parser ignores
// that of a part which is not open in the innermost table, but Firefox may
// take it for that of a table around it.
func (t *tables) end(name string) bool {
	place, part := places[name]
	switch n := len(t.open); {
	case n == 0:
	case name == "table":
		t.open = t.open[:n-1]
	case part:
		last := &t.open[n-1]
		if last.parts[place] != name {
			return false
		}
		clear(last.parts[place:])
	}
	return true
}
