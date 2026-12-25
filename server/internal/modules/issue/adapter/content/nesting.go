package content

import (
	"slices"

	"golang.org/x/net/html"
)

// formatting are the permitted elements that do not end with the block they
// were opened in: until its end tag, HTML's parser opens such an element
// again, with its attributes, in every block that follows.
var formatting = map[string]bool{
	"a": true, "b": true, "code": true, "em": true, "i": true, "s": true, "small": true, "strike": true, "strong": true,
	"tt": true, "u": true,
}

// attributed are the permitted elements that the policy removes when they
// have no attribute.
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
	// maxInside is how many other elements may be open inside a formatting
	// element that its end tag closes: past seven, HTML's parser gives up.
	maxInside = 7
)

// tableParts are the permitted elements that an end tag inside them does not
// reach out of, to a formatting element around them.
var tableParts = map[string]bool{"caption": true, "table": true, "td": true, "th": true}

// nesting follows the elements a body opens and closes, and decides which
// tags to leave out so that no more than maxFormatting formatting elements
// are open at once. HTML's parser does not heed every end tag, so a
// formatting element counts as closed only where the parser surely closes it:
// the count is never below the browser's.
type nesting struct {
	open  []string       // the elements open, the innermost last
	count map[string]int // the formatting elements open, by name
	total int            // the formatting elements open
	left  map[string]int // the start tags left out whose end tags are to come, by name
	ended bool           // whether the last tag of a link, or end tag, surely ended an element
}

func newNesting() *nesting {
	return &nesting{count: map[string]int{}, left: map[string]int{}}
}

// start reports whether to keep a start tag.
func (n *nesting) start(token html.Token) bool {
	name := token.Data
	if len(token.Attr) == 0 && attributed[name] {
		n.left[name]++
		return false
	}
	if voidElements[name] {
		return true
	}
	if name == "a" {
		n.ended = n.close(name) // A link ends where the next one begins.
	}
	if formatting[name] {
		if n.total == maxFormatting || n.count[name] == maxAlike {
			n.left[name]++
			return false
		}
		n.count[name]++
		n.total++
	}
	n.open = append(n.open, name)
	return true
}

// end reports whether to keep an end tag: not that of a start tag left out.
func (n *nesting) end(name string) bool {
	if n.left[name] > 0 {
		n.left[name]--
		return false
	}
	n.ended = n.close(name)
	return true
}

// close counts the innermost element of the name as closed, if an end tag
// here surely closes it: a formatting element across few enough others, none
// of them a part of a table; any other only when the elements inside it are
// all formatting. It looks at no more than those limits allow, so an end tag
// costs the same in a body of any depth. It reports whether one is closed.
func (n *nesting) close(name string) bool {
	inside := 0
	for i := len(n.open) - 1; i >= 0; i-- {
		switch open := n.open[i]; {
		case open == name:
			n.open = slices.Delete(n.open, i, i+1)
			if formatting[name] {
				n.count[name]--
				n.total--
			}
			return true
		case formatting[open]:
		case !formatting[name] || tableParts[open] || inside == maxInside:
			return false
		default:
			inside++
		}
	}
	return false
}
