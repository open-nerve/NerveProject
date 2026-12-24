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

func project(clean string) domain.RichText {
	root, err := html.Parse(strings.NewReader(clean))
	if err != nil {
		return projectUnparsed(clean)
	}
	result := domain.RichText{HTML: clean, Identity: domain.ContentIdentity{MentionIDs: []uuid.UUID{}, Links: []string{}, Checked: []bool{}, Images: []domain.ContentImage{}}}
	var text strings.Builder
	var visit func(*html.Node)
	visit = func(node *html.Node) {
		if node.Type == html.TextNode {
			text.WriteString(node.Data)
			return
		}
		if node.Type == html.ElementNode {
			if separators[node.Data] {
				text.WriteByte(' ')
				defer text.WriteByte(' ')
			}
			attrs := make(map[string]string, len(node.Attr))
			for _, attr := range node.Attr {
				attrs[attr.Key] = attr.Val
			}
			switch node.Data {
			case "mention-component":
				if attrs["entity_name"] == "user_mention" {
					if id, err := uuid.Parse(attrs["entity_identifier"]); err == nil {
						result.Identity.MentionIDs = append(result.Identity.MentionIDs, id)
						result.HasMention = true
					}
				}
			case "image-component":
				result.HasImage = true
				result.Identity.Images = append(result.Identity.Images, domain.ContentImage{Source: attrs["src"], MayNameAsset: true})
			case "img":
				result.HasImage = true
				// The editor drops an img without a source when it opens the body.
				if source, ok := attrs["src"]; ok {
					result.Identity.Images = append(result.Identity.Images, domain.ContentImage{Source: source})
				}
			case "a":
				if href, ok := attrs["href"]; ok {
					result.Identity.Links = append(result.Identity.Links, href)
				}
			case "input":
				_, checked := attrs["checked"]
				result.Identity.Checked = append(result.Identity.Checked, checked)
			}
		}
		for child := node.FirstChild; child != nil; child = child.NextSibling {
			visit(child)
		}
	}
	visit(root)
	result.Text = singleSpaced(text.String())
	result.Identity.Text = result.Text
	return result
}

// projectUnparsed projects a body the parser refuses, nested more than 512
// elements deep. Its text is read tag by tag; its mentions, links, checkboxes
// and images are not, so its identity holds its whole HTML: any change counts.
func projectUnparsed(clean string) domain.RichText {
	var text strings.Builder
	tokenizer := html.NewTokenizer(strings.NewReader(clean))
	for tokenizer.Next() != html.ErrorToken {
		token := tokenizer.Token()
		if token.Type == html.TextToken {
			text.WriteString(token.Data)
		} else if separators[token.Data] {
			text.WriteByte(' ')
		}
	}
	result := domain.RichText{HTML: clean, Text: singleSpaced(text.String())}
	result.Identity = domain.ContentIdentity{Text: result.Text, Unparsed: clean}
	return result
}

func singleSpaced(text string) string { return strings.Join(strings.Fields(text), " ") }
