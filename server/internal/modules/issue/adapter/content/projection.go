package content

import (
	"strings"
	"uuid"

	"golang.org/x/net/html"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

// separators are the permitted elements that end a word on either side: line
// breaks, those HTML lays out as blocks or table parts, and the images, which
// the editor makes blocks.
var separators = map[string]bool{
	"article": true, "aside": true, "blockquote": true, "br": true, "caption": true, "center": true, "dd": true, "details": true,
	"div": true, "dl": true, "dt": true, "figcaption": true, "figure": true, "footer": true, "h1": true, "h2": true, "h3": true,
	"h4": true, "h5": true, "h6": true, "header": true, "hgroup": true, "hr": true, "image-component": true, "img": true,
	"li": true, "nav": true, "ol": true, "p": true, "pre": true, "summary": true, "table": true, "tbody": true, "td": true,
	"th": true, "thead": true, "tr": true, "ul": true,
}

// projection writes a body tag by tag and reads from it, as it goes, what
// the body's writes need. The order of all it reads is that of the tags:
// where a browser would move misplaced content, this does not.
type projection struct {
	body       domain.RichText
	html, text strings.Builder
	links      links
}

func (p *projection) write(token html.Token) {
	from := p.html.Len()
	p.html.WriteString(token.String())
	p.links.follow(token, from, p.html.Len())
	if token.Type == html.TextToken {
		p.text.WriteString(token.Data)
		return
	}
	if separators[token.Data] {
		p.text.WriteByte(' ')
	}
	if token.Type == html.EndTagToken {
		return
	}
	switch token.Data {
	case "mention-component":
		if attribute(token, "entity_name") == "user_mention" {
			if id, err := uuid.Parse(attribute(token, "entity_identifier")); err == nil {
				p.body.MentionIDs = append(p.body.MentionIDs, id)
			}
		}
	case "image-component":
		p.body.HasImage = true
		// Its source names an asset only when it is one's id as the server writes it.
		source := attribute(token, "src")
		if id, err := uuid.Parse(source); err == nil && id.String() == source {
			p.body.ImageIDs = append(p.body.ImageIDs, id)
		}
	case "img":
		p.body.HasImage = true
	}
}

func (p *projection) richText() domain.RichText {
	p.body.HTML = p.links.without(p.html.String())
	p.body.Text = strings.Join(strings.Fields(p.text.String()), " ")
	return p.body
}

func attribute(token html.Token, key string) string {
	for _, attr := range token.Attr {
		if attr.Key == key {
			return attr.Val
		}
	}
	return ""
}
