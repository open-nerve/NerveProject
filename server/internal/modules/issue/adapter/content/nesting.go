package content

import (
	"slices"

	"golang.org/x/net/html"
)

// formatting are the permitted elements that do not end with the block they
// were opened in: until its end tag, HTML's parser opens such an element
// again, with its attributes, in every block that follows. Only the cell or
// the caption that it was opened in ends it too.
var formatting = map[string]bool{
	"a": true, "b": true, "code": true, "em": true, "i": true, "s": true, "small": true, "strike": true, "strong": true,
	"tt": true, "u": true,
}

// attributed are the permitted elements that are nothing without an
// attribute.
var attributed = map[string]bool{"a": true, "image-component": true, "img": true, "input": true, "mention-component": true}

const (
	// maxFormatting is how many formatting elements may be open at once. A
	// thousand left open would be a thousand elements in each paragraph after
	// them: a body of ordinary length could crash the browser that opens it.
	// With a limit, the browser makes at most a constant times as many
	// elements as the body has tags. The editor opens six at once at most: a,
	// code, em, s, strong and u.
	maxFormatting = 8
	// maxAlike is how many of them may have one name. Of four alike, HTML's
	// parser forgets the first, and a later end tag may then close that one,
	// not the one counted as closed here.
	maxAlike = 3
	// maxInside is how many blocks may be open inside a formatting element
	// that its end tag closes: with one more, and a paragraph, HTML's parser
	// gives up. A paragraph ends where any block begins, so that one at most is
	// open, and it is not followed here.
	maxInside = 6
)

// nesting follows the elements a body opens and closes, and decides which
// tags to leave out so that no more than maxFormatting formatting elements
// are open at once. HTML's parser does not heed every end tag, so an element
// counts as closed only where the parser surely closes it: the count is never
// below the browser's.
type nesting struct {
	blocks  []string         // the blocks open, the innermost last
	formats []format         // the formatting elements open, the innermost last
	tables  []level          // the tables open, each with the cell open in it, the innermost last
	left    map[string][]int // for each start tag left out, by name, how many kept after it are open
	ended   []*link          // the links that have surely ended, until they are taken
}

// format is an open formatting element.
type format struct {
	name   string
	blocks int   // how many of the open blocks are around it
	link   *link // the link that ends with it
}

// level is an open table, or the cell or caption open in one, with how many
// blocks and formatting elements are open around it.
type level struct {
	cell            bool
	blocks, formats int
}

func newNesting() *nesting { return &nesting{left: map[string][]int{}} }

// start reports whether to keep a start tag.
func (n *nesting) start(token html.Token) bool {
	name, left := token.Data, n.left[token.Data]
	keep := (len(token.Attr) > 0 || !attributed[name]) && n.open(name)
	switch {
	case voidElements[name]:
	case !keep:
		n.left[name] = append(left, 0)
	case len(left) > 0:
		left[len(left)-1]++
	}
	return keep
}

// end reports whether to keep an end tag. It is that of the last start tag of
// its name, and goes with it.
func (n *nesting) end(name string) bool {
	if left := n.left[name]; len(left) > 0 {
		if left[len(left)-1] == 0 {
			n.left[name] = left[:len(left)-1]
			return false
		}
		left[len(left)-1]--
	}
	_, part := places[name]
	switch {
	case !part && name != "table":
		n.close(name)
	case len(n.tables) == 0 || name == "colgroup": // It ends no cell.
	default:
		n.closeCell()
		if name == "table" {
			n.tables = n.tables[:len(n.tables)-1]
		}
	}
	return true
}

// open opens an element, and closes those that end where it begins. It
// reports false, and does nothing, where that is one formatting element too
// many.
func (n *nesting) open(name string) bool {
	place, part := places[name]
	last := len(n.tables) - 1
	switch {
	case name == "table":
		if last >= 0 && !n.tables[last].cell {
			n.end(name)
		}
		n.tables = append(n.tables, level{false, len(n.blocks), len(n.formats)})
	case part && last >= 0:
		n.closeCell()
		if place == 2 || name == "caption" {
			n.tables = append(n.tables, level{true, len(n.blocks), len(n.formats)})
		}
	case part, voidElements[name], name == "p":
	case separators[name]:
		switch name { // The end tag of an item may be left out before the next.
		case "li":
			n.close("li")
		case "dd", "dt":
			_ = n.close("dd") || n.close("dt")
		}
		n.blocks = append(n.blocks, name)
	case formatting[name]:
		return n.openFormat(name)
	}
	return true
}

// openFormat opens a formatting element, if there is room for it.
func (n *nesting) openFormat(name string) bool {
	closed := name == "a" && n.close(name) // A link ends where the next one begins.
	alike := 0
	for _, format := range n.formats {
		if format.name == name {
			alike++
		}
	}
	if len(n.formats) == maxFormatting || alike == maxAlike {
		return false
	}
	if name == "a" && !closed {
		n.forgetLinks()
	}
	n.formats = append(n.formats, format{name: name, blocks: len(n.blocks)})
	return true
}

// attach has a link end with the formatting element that was opened last.
func (n *nesting) attach(link *link) { n.formats[len(n.formats)-1].link = link }

// takeEnded takes the links that have surely ended since it was last called.
func (n *nesting) takeEnded() []*link {
	ended := n.ended
	n.ended = nil
	return ended
}

// forgetLinks has the links that are open in the innermost cell never end.
// Where another begins that does not surely end them, directly in a table,
// the browser forgets the first one but stays in it.
func (n *nesting) forgetLinks() {
	from, last := 0, len(n.tables)-1
	if last >= 0 && !n.tables[last].cell {
		last-- // The table is in that cell, if in any: right in a table, it would have ended that.
	}
	if last >= 0 {
		from = n.tables[last].formats
	}
	for i := from; i < len(n.formats); i++ {
		n.formats[i].link = nil
	}
}

// close closes the innermost block or formatting element of the name, if an
// end tag here surely does, and reports whether it does: a block if no other
// is open in it, a formatting element if not too many are. None reaches out of
// a table or a cell. It looks at no more than those limits allow, so an end
// tag costs the same in a body of any depth.
func (n *nesting) close(name string) bool {
	var around level
	if last := len(n.tables) - 1; last >= 0 {
		around = n.tables[last]
	}
	if last := len(n.blocks) - 1; last >= around.blocks && n.blocks[last] == name {
		n.shut(last)
		return true
	}
	for i := len(n.formats) - 1; i >= around.formats; i-- {
		if n.formats[i].name == name {
			if len(n.blocks)-n.formats[i].blocks > maxInside {
				return false
			}
			n.drop(i, i+1)
			return true
		}
	}
	return false
}

// closeCell closes the cell or caption open in the innermost table, with all
// in it, and the blocks right in the table, out of which the browser has
// moved them.
func (n *nesting) closeCell() {
	last := n.tables[len(n.tables)-1]
	if last.cell {
		n.tables = n.tables[:len(n.tables)-1]
		n.drop(last.formats, len(n.formats))
	}
	n.shut(last.blocks)
}

// shut closes the blocks from one on. The formatting elements in them open
// again outside.
func (n *nesting) shut(from int) {
	n.blocks = n.blocks[:from]
	for i := range n.formats {
		n.formats[i].blocks = min(n.formats[i].blocks, from)
	}
}

// drop takes out formatting elements that have closed.
func (n *nesting) drop(from, to int) {
	for _, format := range n.formats[from:to] {
		if format.link != nil {
			n.ended = append(n.ended, format.link)
		}
	}
	n.formats = slices.Delete(n.formats, from, to)
}
