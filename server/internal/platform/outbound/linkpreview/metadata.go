package linkpreview

import (
	"strings"

	"golang.org/x/net/html"
)

// pageMetadata is the text of a page's first title and the address of its
// best icon. It reads the page tag by tag and builds no tree: anyone may have
// written the page, and its tree could be thousands of times its size.
func pageMetadata(body []byte, contentType string) (*string, string) {
	page := html.NewTokenizer(pageReader(body, contentType))
	var title *string
	var icon string
	titled, best := false, 4
	for {
		switch page.Next() {
		case html.ErrorToken:
			return title, icon
		case html.StartTagToken, html.SelfClosingTagToken:
			switch tag := page.Token(); tag.Data {
			case "title":
				if !titled {
					titled, title = true, titleText(page)
				}
			case "link":
				rel, href := "", ""
				for _, attr := range tag.Attr {
					switch attr.Key {
					case "rel":
						rel = attr.Val
					case "href":
						href = strings.TrimSpace(attr.Val)
					}
				}
				if rank := iconRank(rel); href != "" && rank < best {
					best, icon = rank, href
				}
			}
		}
	}
}

// titleText is the text of the title whose start tag was just read, at most
// 255 characters, nil when it is empty. All up to the end tag is one text,
// with its entities decoded once.
func titleText(page *html.Tokenizer) *string {
	if page.Next() != html.TextToken {
		return nil
	}
	text := strings.TrimSpace(string(page.Text()))
	if runes := []rune(text); len(runes) > 255 {
		text = string(runes[:255])
	}
	if text == "" {
		return nil
	}
	return &text
}

func iconRank(rel string) int {
	icon, shortcut, apple, precomposed := false, false, false, false
	for _, token := range strings.FieldsFunc(strings.ToLower(rel), func(r rune) bool {
		return r == ' ' || r == '\t' || r == '\n' || r == '\r' || r == '\f'
	}) {
		switch token {
		case "icon":
			icon = true
		case "shortcut":
			shortcut = true
		case "apple-touch-icon":
			apple = true
		case "apple-touch-icon-precomposed":
			precomposed = true
		}
	}
	switch {
	case icon && !shortcut:
		return 0
	case icon:
		return 1
	case apple:
		return 2
	case precomposed:
		return 3
	default:
		return 4
	}
}
