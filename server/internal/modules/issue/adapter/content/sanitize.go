package content

import (
	"regexp"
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

// Sanitizer owns policies built once and read concurrently thereafter.
type Sanitizer struct {
	policy, textPolicy *bluemonday.Policy
	color              *regexp.Regexp
}

func NewSanitizer() *Sanitizer {
	color := colorPattern()
	return &Sanitizer{policy: editorPolicy(color), textPolicy: bluemonday.StrictPolicy(), color: color}
}

func (s *Sanitizer) Clean(input string) domain.RichText {
	tokenizer := html.NewTokenizer(strings.NewReader(s.policy.Sanitize(input)))
	var output strings.Builder
	for {
		kind := tokenizer.Next()
		if kind == html.ErrorToken {
			break
		}
		token := tokenizer.Token()
		if kind == html.StartTagToken || kind == html.SelfClosingTagToken {
			attrs := token.Attr[:0]
			for _, attr := range token.Attr {
				if (token.Data == "image-component" && attr.Key == "src") || (token.Data == "div" && attr.Key == "data-emoji-url") {
					value, ok := safeURL(attr.Val)
					if !ok {
						continue
					}
					attr.Val = value
				}
				if editorColorAttribute(token.Data, attr.Key) {
					attr.Val = strings.TrimSpace(attr.Val)
					if !s.color.MatchString(attr.Val) && attr.Val != "light-blue" && attr.Val != "dark-blue" {
						continue
					}
				}
				attrs = append(attrs, attr)
			}
			token.Attr = attrs
		}
		if kind == html.SelfClosingTagToken && !voidElements[token.Data] {
			token.Type = html.StartTagToken
			output.WriteString(token.String() + "</" + token.Data + ">")
			continue
		}
		output.WriteString(token.String())
	}
	return s.project(output.String())
}
