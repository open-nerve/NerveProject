package content

import "golang.org/x/net/html"

// maxWidgets is how many widgets a body may have, of all kinds together. For
// each that comes, the binding of React to the editor goes through all that are
// there: ten thousand images took Chromium eight seconds to open and eleven for
// every click, and forty thousand code blocks some minutes. With 2,000, a page
// opens in a second or two. What people write has some dozens.
const maxWidgets = 2000

// isWidget reports whether the element of a start tag is one: an image, a code
// block, a mention or a callout. These are what the web app's editor has React
// draw, by the tags that it reads them from; all else it draws by itself.
// Another that it comes to draw so belongs here too.
func isWidget(token html.Token) bool {
	switch token.Data {
	case "image-component", "img", "mention-component", "pre":
		return true
	case "div":
		return attribute(token, "data-block-type") == "callout-component"
	}
	return false
}
