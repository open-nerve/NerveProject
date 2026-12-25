package content

import (
	"slices"
	"strings"

	"golang.org/x/net/html"
)

// nesting follows which elements HTML's parser has open, tag by tag, and
// decides which tags to leave out so that they are never too many, nor too much
// work for the browser. It is a small model of that parser, exact for what the
// policy permits: a test holds it against a real one.
//
// These rules of the HTML standard it follows:
//   - A block, which is what the standard calls special, ends the paragraph that
//     it begins in, as an hr does; li, dd and dt end the item before them, and a
//     heading one right before it. As in any document without a doctype, a table
//     does not end a paragraph.
//   - An end tag ends the innermost element of its name with all that is in it,
//     that of a heading any heading. It does not reach out of a cell or caption,
//     nor </li> out of its list, nor that of what is no block out of the block
//     that it is in.
//   - A formatting element that has closed with a block around it opens again
//     with the next text, or element that is no block and no part of a ruby text.
//     It ends with its end tag, which leaves the blocks in it open beside it, or
//     with the cell that it began in; and an a where the next a begins.
//   - These open none again: a line feed that is all of the text right after the
//     start tag of a pre; white space right in a table; and a hidden input in a
//     table but in no cell of it.
//   - White space in an element right in a table opens them again, but not in
//     Firefox. Where it would, a wbr is written before it: at that tag every
//     browser opens them again, and so all have the same elements open.
//   - In a ruby element, rt, rp and rtc end the part before them.
//   - A part of a table ends the cell before it, and what is right in the table.
//     It is nothing outside of a table. A table ends one that it begins right in.
//
// These it does not follow:
//   - Of four formatting elements alike, the parser forgets the first. There are
//     never more than maxAlike.
//   - The body, rows and column groups of a table are only counted, with its
//     cell, as nothing else is ever open in them. A table that has a row but no
//     cell yet is three elements, and counts two.
//   - An element right in a table ends up before it in the tree. It is open all
//     the same.
//   - </p> without a paragraph makes an empty one, but leaves nothing open.
//   - In Firefox, unlike in the standard, </rt>, </rp> and </rtc> may end parts of
//     a ruby text around theirs as well. The end tag of one of these then ends
//     nothing there, and leaves open what it ends here.
//   - What the policy does not permit, as forms, templates and svg, never comes,
//     nor does a NUL, which the parser drops: the writes refuse it.
type nesting struct {
	open    []element         // the innermost last; of a table, only itself and the cell
	formats []*format         // the formatting elements that no end tag has closed yet, the innermost last
	tables  []level           // the tables open, each with the cell open in it, the innermost last
	kept    map[string][]bool // for each start tag that no end tag has met yet, by name, whether it was kept
	ended   []*link           // the links that have ended, until they are taken
	pre     bool              // whether the start tag of a pre has just been read

	elements int // how many have opened so far, or a few more
	moved    int // how many of them the browser has moved
	widgets  int // how many of them are widgets
}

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
	// elements as the body has tags. The editor opens eight at once at most: a,
	// code, em, s, strong and u, and two of small and tt in all.
	maxFormatting = 8
	// maxAlike is how many of them may have one name. Of four alike, HTML's
	// parser forgets the first, which is not followed here.
	maxAlike = 3
	// maxOpen is how many elements may be open at once, a table with its body,
	// a row and a cell being four. For each tag, a browser may go through all
	// that are open: a hundred thousand took Chromium twenty seconds. And with
	// some thousand blocks in one another, the editor cannot open the body.
	// Browsers mean to stop at 512, but Chromium goes on in tables, and where a
	// formatting element ends around a block. Mails lay out tables in tables,
	// though not ten deep.
	maxOpen = 300
	// maxMoved is how many elements the browser may have to move for the end
	// tags of formatting elements, all together. Where such an element ends
	// around open blocks, the browser moves these out of it one after another,
	// each with all that it holds: a few elements in what people and programs
	// write, and minutes of work in a long body made for it.
	maxMoved = 100000
)

// element is an open element. A block is what HTML calls special.
type element struct {
	name   string
	block  bool
	format *format // nil if it is no formatting element
}

// format is a formatting element. It closes with a block around it, and opens
// again with the content that follows.
type format struct {
	name string
	open bool
	from int   // how many elements had opened before it
	link *link // the link that ends with it
}

// level is an open table, or the cell or caption open in one.
type level struct {
	cell    bool
	open    int // where in the open elements those in it begin
	formats int // where in the formatting elements those begin that open again in it
}

func newNesting() *nesting { return &nesting{kept: map[string][]bool{}} }

// level is the innermost one. Outside of all tables is as in a cell.
func (n *nesting) level() level {
	if last := len(n.tables) - 1; last >= 0 {
		return n.tables[last]
	}
	return level{cell: true}
}

// leaves reports whether to leave a tag out: that of an element that would be
// nothing or one too many, its end tag, the parts of a table left out, and an
// end tag that would not end its element. An end tag is that of the last start
// tag of its name.
func (n *nesting) leaves(token html.Token) bool {
	name := token.Data
	_, part := places[name]
	if part {
		name = "table"
	}
	kept, keep := n.kept[name], true
	last := len(kept) - 1
	if last >= 0 {
		keep = kept[last]
	}
	switch {
	case part:
	case token.Type != html.EndTagToken:
		keep = (len(token.Attr) > 0 || !attributed[name]) && n.room(token)
		if !voidElements[name] {
			n.kept[name] = append(kept, keep)
		}
	case keep && n.stays(name):
		return true // The end tag of that element is yet to come.
	case last >= 0:
		n.kept[name] = kept[:last]
	}
	return !keep
}

// room reports whether the element of a start tag may come. Widgets and
// formatting have limits of their own. A link may not where it would not end
// the one before, nor a summary in another: for each tag in many of those,
// Chromium may take as long as the square of their number.
func (n *nesting) room(token html.Token) bool {
	name := token.Data
	open := len(n.open) + len(n.tables) // A table and its cell count twice, for the body and the row.
	switch {
	case n.widgets == maxWidgets && isWidget(token):
		return false
	case voidElements[name]:
		return true
	case name == "table":
		return open+4 <= maxOpen
	case name == "summary" && slices.ContainsFunc(n.open, func(open element) bool { return open.name == name }):
		return false
	case !formatting[name]:
		return open < maxOpen
	case name == "a" && n.stays(name):
		return false
	}
	alike := 0
	for _, format := range n.formats {
		if format.name == name {
			alike++
		}
	}
	return len(n.formats) < maxFormatting && alike < maxAlike
}

// start opens the element of a start tag, and closes those that end there.
func (n *nesting) start(token html.Token) {
	name := token.Data
	n.elements++
	if isWidget(token) {
		n.widgets++
	}
	n.pre = name == "pre"
	place, part := places[name]
	switch {
	case part && len(n.tables) == 0: // The parser ignores it.
	case part:
		n.closeCell()
		if place == 2 || name == "caption" {
			n.push(name, true)
			n.tables = append(n.tables, level{true, len(n.open), len(n.formats)})
		}
	case name == "table":
		if !n.level().cell {
			n.end(name) // A table ends where another begins outside of its cells.
		}
		n.push(name, true)
		n.tables = append(n.tables, level{false, len(n.open), n.level().formats})
	case formatting[name]:
		if name == "a" {
			n.closeFormat(name) // A link ends where the next begins.
		}
		n.formats = append(n.formats, &format{name: name})
		n.reopen()
	case name == "hr":
		n.close("p")
	case name == "input" && !n.level().cell && strings.EqualFold(attribute(token, "type"), "hidden"): // In a table but in no cell, it is no content.
	case voidElements[name]:
		n.reopen()
	case isBlock(name):
		n.closeBefore(name)
		n.push(name, true)
	case name == "rp", name == "rt", name == "rtc":
		n.closeRuby(name)
		n.push(name, false)
	default:
		n.reopen()
		n.push(name, false)
	}
}

func (n *nesting) push(name string, block bool) {
	n.open = append(n.open, element{name: name, block: block})
}

// text reads a text.
func (n *nesting) text(text string) {
	if n.opens(text) {
		n.reopen()
	}
	n.pre = false
}

// opens reports whether a text opens the formatting elements again. White space
// right in a table does not, nor a line feed alone right after the start tag of
// a pre, which the parser drops.
func (n *nesting) opens(text string) bool {
	return (n.current() != "table" || !blank(text)) && (!n.pre || text != "\n")
}

// opensNoneInFirefox reports whether a text that opens formatting elements
// again elsewhere does not in Firefox: white space in an element right in a
// table.
func (n *nesting) opensNoneInFirefox(text string) bool {
	last := len(n.formats) - 1
	return blank(text) && n.opens(text) && !n.level().cell && last >= n.level().formats && !n.formats[last].open
}

// end closes the element of an end tag.
func (n *nesting) end(name string) {
	n.pre = false
	_, part := places[name]
	switch {
	case formatting[name]:
		n.closeFormat(name)
	case !part && name != "table":
		n.close(name)
	case len(n.tables) == 0 || name == "colgroup": // It ends no cell.
	default:
		n.closeCell()
		if name == "table" {
			n.shut(n.level().open - 1)
			n.tables = n.tables[:len(n.tables)-1]
		}
	}
}

func isBlock(name string) bool   { return separators[name] && name != "image-component" }
func isHeading(name string) bool { return len(name) == 2 && name[0] == 'h' && name != "hr" }
func blank(text string) bool     { return strings.Trim(text, " \t\r\n\f") == "" }

// close closes the innermost element that an end tag of the name ends. The
// parser looks for none out of the cell, for an item not out of its list, and
// for what is no block not out of the block that it is in.
func (n *nesting) close(name string) {
	block, heading := isBlock(name), isHeading(name)
	for i := len(n.open) - 1; i >= n.level().open; i-- {
		switch open := n.open[i]; {
		case open.name == name, heading && isHeading(open.name):
			n.shut(i)
			return
		case open.block && !block, name == "li" && (open.name == "ul" || open.name == "ol"):
			return
		}
	}
}

// closeBefore closes what a block ends where it begins: the item before one,
// a paragraph, and a heading right before another.
func (n *nesting) closeBefore(name string) {
	term := name == "dd" || name == "dt"
	for i, look := len(n.open)-1, term || name == "li"; look && i >= n.level().open; i-- {
		open := n.open[i]
		if open.name == name || term && (open.name == "dd" || open.name == "dt") {
			n.shut(i)
			break
		}
		look = !open.block || open.name == "div" || open.name == "p"
	}
	n.close("p")
	if isHeading(name) && isHeading(n.current()) {
		n.shut(len(n.open) - 1)
	}
}

// closeRuby closes what a part of a ruby text ends where it begins.
func (n *nesting) closeRuby(name string) {
	ends := []string{"dd", "dt", "li", "p", "rp", "rt"}
	if name == "rtc" {
		ends = append(ends, name)
	}
	ruby := slices.ContainsFunc(n.open[n.level().open:], func(open element) bool { return open.name == "ruby" })
	for ruby && slices.Contains(ends, n.current()) {
		n.shut(len(n.open) - 1)
	}
}

// current is the innermost element.
func (n *nesting) current() string {
	if last := len(n.open) - 1; last >= 0 {
		return n.open[last].name
	}
	return ""
}

// reopen opens the formatting elements again that have closed with a block.
func (n *nesting) reopen() {
	from := len(n.formats)
	for from > n.level().formats && !n.formats[from-1].open {
		from--
	}
	for _, format := range n.formats[from:] {
		n.elements++
		format.open, format.from = true, n.elements
		n.open = append(n.open, element{name: format.name, format: format})
	}
}

// last is the last formatting element of the name that is of the innermost
// cell, and where it is open, -1 if it is not.
func (n *nesting) last(name string) (*format, int) {
	for _, format := range slices.Backward(n.formats[n.level().formats:]) {
		if format.name == name {
			return format, slices.IndexFunc(n.open, func(open element) bool { return open.format == format })
		}
	}
	return nil, -1
}

// stays reports whether the last formatting element of the name stays open
// where a tag should end it: around the table that the tag is right in; with
// eight blocks open in it, after which the parser gives up; or for all that the
// browser would have to move.
func (n *nesting) stays(name string) bool {
	format, at := n.last(name)
	if at < 0 {
		return false
	}
	blocks := 0
	for _, open := range n.open[at:] {
		if open.block {
			blocks++
		}
	}
	return at < n.level().open || blocks >= 8 || n.moved+blocks*(n.elements-format.from) > maxMoved
}

// closeFormat closes a formatting element as its end tag does. The blocks in
// it stay open, beside it: by what HTML calls the adoption agency, it goes on
// in one after another, until none is left.
func (n *nesting) closeFormat(name string) {
	format, at := n.last(name)
	if format == nil {
		return
	}
	for at >= 0 {
		block := slices.IndexFunc(n.open[at:], func(open element) bool { return open.block })
		if block < 0 {
			n.shut(at)
			break
		}
		n.moved += n.elements - format.from
		at = n.adopt(at, at+block)
	}
	n.forget(format)
}

// adopt has a formatting element go on right in the outermost block that is
// open in it, and returns where it is open then. What is between the two
// closes, but for formatting elements that are among the three next to the
// block.
func (n *nesting) adopt(at, block int) int {
	var near []element
	for i := at + 1; i < block; i++ {
		switch open := n.open[i]; {
		case open.format == nil:
		case block-i > 3:
			n.forget(open.format)
		default:
			near = append(near, open)
		}
	}
	n.open = slices.Replace(n.open, at, block+1, append(near, n.open[block], n.open[at])...)
	return at + len(near) + 1
}

// closeCell closes the cell or caption open in the innermost table, with all
// in it, and what is right in the table, out of which the browser has moved
// it.
func (n *nesting) closeCell() {
	if in := n.level(); in.cell {
		n.shut(in.open - 1)
		for len(n.formats) > in.formats {
			n.forget(n.formats[len(n.formats)-1])
		}
		n.tables = n.tables[:len(n.tables)-1]
	}
	n.shut(n.level().open)
}

// shut closes the open elements from one on.
func (n *nesting) shut(from int) {
	for _, open := range n.open[from:] {
		if open.format != nil {
			open.format.open = false
		}
	}
	n.open = n.open[:from]
}

// forget takes out a formatting element that does not open again.
func (n *nesting) forget(format *format) {
	if format.link != nil {
		n.ended = append(n.ended, format.link)
	}
	i := slices.Index(n.formats, format)
	n.formats = slices.Delete(n.formats, i, i+1)
}

// attach has a link end with the formatting element that was opened last.
func (n *nesting) attach(link *link) { n.formats[len(n.formats)-1].link = link }

// takeEnded takes the links that have ended since it was last called.
func (n *nesting) takeEnded() []*link {
	ended := n.ended
	n.ended = nil
	return ended
}
