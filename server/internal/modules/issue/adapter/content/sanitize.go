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
	nesting := newNesting()
	body := projection{links: links{nesting: nesting}}
	for tokenizer.Next() != html.ErrorToken {
		token := tokenizer.Token()
		switch token.Type {
		case html.StartTagToken, html.SelfClosingTagToken:
			closed := token.Type == html.SelfClosingTagToken && !voidElements[token.Data]
			if closed {
				token.Type = html.StartTagToken
			}
			token.Attr = attributes(token)
			if nesting.start(token) {
				body.write(token)
			}
			if closed && nesting.end(token.Data) {
				body.write(html.Token{Type: html.EndTagToken, Data: token.Data})
			}
		case html.EndTagToken:
			if nesting.end(token.Data) {
				body.write(token)
			}
		default:
			body.write(token)
		}
	}
	return body.richText()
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
			if !stillURL(attr.Val) {
				continue
			}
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
