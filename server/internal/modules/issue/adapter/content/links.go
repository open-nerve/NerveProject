package content

import (
	"slices"
	"strings"

	"golang.org/x/net/html"
)

// maxLinkRepeated is how many bytes of a link the editor may write after it
// has written the link once. It writes a link anew, address and all, in every
// block that the link runs through, an image being one: a long address around many paragraphs, in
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
// runs through is known only once it has ended, so the addresses of those that
// are repeated too much are taken out in the end.
type links struct {
	nesting *nesting
	blocks  int     // how many had content so far, each once more after a link in it
	apart   bool    // whether a block or a link has begun or ended since the last content
	all     []*link // in the order of the body
}

// link is a link of a body, or an a without an address, which is none.
type link struct {
	tag        html.Token
	start, end int // where in the HTML its start tag is
	from, to   int // the count of the blocks where it begins and ends, 0 when it has no end
}

// follow reads the token just written, from one place in the HTML to another.
// A link counts the block that it begins in at once, as the browser may move
// white space there.
func (l *links) follow(token html.Token, from, to int) {
	for _, link := range l.nesting.takeEnded() {
		link.to = l.blocks
	}
	switch {
	case token.Type == html.TextToken:
		if !blank(token.Data) {
			l.content()
		}
	case token.Data == "a":
		l.apart = true
		if token.Type == html.StartTagToken {
			l.content()
			l.all = append(l.all, &link{tag: token, start: from, end: to, from: l.blocks})
			l.nesting.attach(l.all[len(l.all)-1])
		}
	case token.Data == "img" || token.Data == "image-component":
		l.apart = true
		if token.Type != html.EndTagToken {
			l.content()
			l.apart = true
		}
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

// repeated reports whether the editor would repeat a link past the limit.
func (l *links) repeated(link *link) bool {
	to := link.to
	if to == 0 {
		to = l.blocks
	}
	return (link.end-link.start)*(to-link.from) > maxLinkRepeated
}

// without is the HTML without the addresses of the links that would be
// repeated past the limit. Their tags stay, with an empty attribute if none is
// left, as without any they would go the next time: what their end tags have
// closed would be open then.
func (l *links) without(body string) string {
	var kept strings.Builder
	from := 0
	for _, link := range l.all {
		if !l.repeated(link) {
			continue
		}
		link.tag.Attr = slices.DeleteFunc(link.tag.Attr, func(attr html.Attribute) bool { return attr.Key == "href" })
		if len(link.tag.Attr) == 0 {
			link.tag.Attr = []html.Attribute{{Key: "class"}}
		}
		kept.WriteString(body[from:link.start] + link.tag.String())
		from = link.end
	}
	kept.WriteString(body[from:])
	return kept.String()
}
