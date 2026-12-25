package content

import (
	"strings"

	"golang.org/x/net/html"
)

// maxLinkRepeated is how many bytes of a link the editor may write after it
// has written the link once. It writes a link anew, address and all, in every
// block that the link runs through: a long address around many paragraphs, in
// a body of ordinary length, could be gigabytes, and crash the browser as soon
// as the body is edited. An address of a few thousand characters may run
// through some twenty blocks, one of a hundred through hundreds, and a link
// in one block may be of any length.
const maxLinkRepeated = 1 << 16

// lines are the permitted blocks that are a line of text to the editor: white
// space alone is content in them, and nothing between other blocks.
var lines = map[string]bool{"p": true, "h1": true, "h2": true, "h3": true, "h4": true, "h5": true, "h6": true}

// breaks reports whether a tag sets the text on either side of it in blocks of
// their own: that of a block, or one that may end a block before it although
// that has no end tag. A line break does not.
func breaks(name string) bool {
	switch name {
	case "br":
		return false
	case "col", "colgroup", "rp", "rt", "rtc":
		return true
	}
	return separators[name]
}

// links follows the links of a body as it is written. How many blocks a link
// runs through is known only once it has ended, so it keeps where the tags
// are, to take out in the end those of a link that is repeated too much.
type links struct {
	nesting *nesting
	blocks  int       // how many had content so far, each once more after a link in it
	apart   bool      // whether a block or a link has begun or ended since the last content
	last    *link     // the link that the next end tag of one may end
	tags    []linkTag // in the order of the body
}

// link is a link of a body, or an a without an address, which is none.
type link struct {
	size     int // the bytes of its start tag
	from, to int // the count of the blocks where it begins and ends, 0 when it has no end
}

// linkTag is where in the HTML a tag of a link is. A start tag may also end
// the link before it, and an end tag may end none.
type linkTag struct {
	from, to     int
	begins, ends *link
}

// follow reads the token just written, from one place in the HTML to another.
func (l *links) follow(token html.Token, from, to int) {
	switch {
	case token.Type == html.TextToken:
		if strings.Trim(token.Data, " \t\r\n\f") != "" {
			l.content()
		}
	case token.Data == "a":
		l.tag(token.Type == html.StartTagToken, from, to)
	case breaks(token.Data):
		l.apart = true
		if token.Type == html.StartTagToken && lines[token.Data] {
			l.content()
		}
	case token.Type != html.EndTagToken:
		l.content()
	}
}

// content counts the block that it is in, if it is the first there.
func (l *links) content() {
	if l.apart {
		l.apart = false
		l.blocks++
	}
}

// tag reads a tag of a link. A link counts the block that it begins in at
// once, as the browser may move white space there. One that has not ended for
// sure where another begins never ends: directly in a table, the browser then
// forgets the first link, and stays in it.
func (l *links) tag(begins bool, from, to int) {
	tag := linkTag{from: from, to: to}
	if l.last != nil && l.nesting.ended {
		l.last.to = l.blocks
		tag.ends, l.last = l.last, nil
	}
	l.apart = true
	if begins {
		l.content()
		tag.begins = &link{size: to - from, from: l.blocks}
		l.last = tag.begins
	}
	l.tags = append(l.tags, tag)
}

// repeated reports whether the editor would repeat a link past the limit.
func (l *links) repeated(link *link) bool {
	if link == nil {
		return false
	}
	to := link.to
	if to == 0 {
		to = l.blocks
	}
	return link.size*(to-link.from) > maxLinkRepeated
}

// without is the HTML without the links that would be repeated past the
// limit, their content left in place. The link that such a one ended still
// ends there.
func (l *links) without(body string) string {
	var kept strings.Builder
	from := 0
	for _, tag := range l.tags {
		if !l.repeated(tag.begins) && (tag.begins != nil || !l.repeated(tag.ends)) {
			continue
		}
		kept.WriteString(body[from:tag.from])
		if tag.begins != nil && tag.ends != nil && !l.repeated(tag.ends) {
			kept.WriteString("</a>")
		}
		from = tag.to
	}
	kept.WriteString(body[from:])
	return kept.String()
}
