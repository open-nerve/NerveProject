package content

import (
	"strings"

	"github.com/microcosm-cc/bluemonday"
	"golang.org/x/net/html"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

var _ app.HTMLSanitizer = (*Sanitizer)(nil)

// voidElements are HTML's elements without content. A slash does not close
// any other start tag: the element stays open and takes in what follows it.
var voidElements = map[string]bool{
	"area": true, "base": true, "br": true, "col": true, "embed": true, "hr": true, "img": true,
	"input": true, "link": true, "meta": true, "source": true, "track": true, "wbr": true,
}

// Sanitizer owns a policy built once and read concurrently thereafter.
type Sanitizer struct{ policy *bluemonday.Policy }

func NewSanitizer() *Sanitizer { return &Sanitizer{policy: editorPolicy()} }

// Clean removes what the policy does not permit and reads from the rest what
// its writes need. It goes tag by tag and builds no tree, so that its cost
// is in the length of the body, whatever its shape. Cleaning the HTML it
// answers again changes nothing.
func (s *Sanitizer) Clean(input string) domain.RichText {
	tokenizer := html.NewTokenizer(strings.NewReader(s.policy.Sanitize(input)))
	body := newCleaned()
	for tokenizer.Next() != html.ErrorToken {
		body.read(tokenizer.Token())
	}
	return body.richText()
}

// cleaned is a body as it is cleaned, one tag after another.
type cleaned struct {
	projection
	nesting *nesting
	tables  tables
}

func newCleaned() *cleaned {
	nesting := newNesting()
	return &cleaned{projection: projection{links: links{nesting: nesting}}, nesting: nesting}
}

func (c *cleaned) read(token html.Token) {
	switch token.Type {
	case html.StartTagToken, html.SelfClosingTagToken:
		closed := token.Type == html.SelfClosingTagToken && !voidElements[token.Data]
		if closed {
			token.Type = html.StartTagToken
		}
		token.Attr = attributes(token)
		if !c.nesting.leaves(token) {
			if !c.tables.start(&token) {
				head := c.tables.group() == "thead" && token.Data != "caption"
				c.read(html.Token{Type: html.EndTagToken, Data: "table"})
				c.read(html.Token{Type: html.StartTagToken, Data: "table"})
				if head { // Its rows go on in one. The parser opens any other part by itself.
					c.read(html.Token{Type: html.StartTagToken, Data: "thead"})
				}
				c.tables.start(&token)
			}
			c.nesting.start(token)
			c.write(token)
		}
		if closed {
			c.read(html.Token{Type: html.EndTagToken, Data: token.Data})
		}
	case html.EndTagToken:
		if token.Data == "br" { // To HTML's parser, a line break. No other end tag stands for content.
			c.read(html.Token{Type: html.StartTagToken, Data: "br"})
		} else if !c.nesting.leaves(token) && c.tables.end(token.Data) {
			c.nesting.end(token.Data)
			c.write(token)
		}
	default:
		if c.nesting.opensNoneInFirefox(token.Data) {
			c.read(html.Token{Type: html.StartTagToken, Data: "wbr"}) // At a tag, it does.
		}
		c.nesting.text(token.Data)
		c.write(token)
	}
}

// attributes are those of token that are safe to keep, by rules the policy
// has no words for.
func attributes(token html.Token) []html.Attribute {
	attrs := token.Attr[:0]
	for _, attr := range token.Attr {
		switch {
		case token.Data == "image-component" && attr.Key == "src", token.Data == "div" && attr.Key == "data-emoji-url":
			value, ok := safeURL(attr.Val)
			if !ok {
				continue
			}
			attr.Val = value
		case attr.Key == "href" || attr.Key == "src":
			attr.Val = strings.TrimSpace(attr.Val) // Before an empty fragment, url.URL keeps some.
			if !stillURL(attr.Val) {
				continue
			}
		case attr.Key == "colspan" && span(attr.Val, maxColspan) == 0, attr.Key == "rowspan" && span(attr.Val, maxRowspan) == 0:
			continue
		case attr.Key == "style":
			attr.Val = permittedStyles(token.Data, attr.Val)
			if attr.Val == "" {
				continue
			}
		case editorColorAttribute(token.Data, attr.Key):
			attr.Val = strings.TrimSpace(attr.Val)
			if len(attr.Val) > maxColor || !colors.MatchString(attr.Val) && attr.Val != "light-blue" && attr.Val != "dark-blue" {
				continue
			}
		}
		attrs = append(attrs, attr)
	}
	return attrs
}
