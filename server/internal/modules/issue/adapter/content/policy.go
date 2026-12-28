package content

import (
	"net/url"
	"strings"
	"unicode"

	"github.com/microcosm-cc/bluemonday"
)

// editorPolicy is which elements, attributes and addresses a body may have.
// The contract's general description tells those who write programs about it,
// in its section on rich text.
func editorPolicy() *bluemonday.Policy {
	p := bluemonday.NewPolicy()
	// Plane pins nh3 0.2.18, whose ammonia 4.0.0 defaults define the base tags.
	// Without bdi, which the editor does not know: to find out which way its text
	// runs, a browser goes through all of it again for each element in it.
	p.AllowElements(
		"a", "abbr", "acronym", "area", "article", "aside", "b", "bdo", "blockquote", "br",
		"caption", "center", "cite", "code", "col", "colgroup", "data", "dd", "del", "details", "dfn", "div", "dl", "dt",
		"em", "figcaption", "figure", "footer", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hgroup", "hr",
		"i", "img", "ins", "kbd", "li", "map", "mark", "nav", "ol", "p", "pre", "q", "rp", "rt", "rtc", "ruby",
		"s", "samp", "small", "span", "strike", "strong", "sub", "summary", "sup", "table", "tbody", "td", "th", "thead",
		"time", "tr", "tt", "u", "ul", "var", "wbr",
		"mention-component", "image-component", "label", "input",
	)
	p.AllowAttrs("class", "id", "title", "role", "aria-label", "aria-hidden", "start", "type", "xmlns",
		"data-tight", "data-node-type", "data-type", "data-checked", "data-background-color", "data-text-color", "data-name").Globally()
	p.AllowAttrs("data-icon-name", "data-icon-color", "data-background", "data-emoji-unicode", "data-emoji-url", "data-logo-in-use", "data-block-type").OnElements("div")
	// These permitted tags are absent from bluemonday's implicit no-attribute
	// set. Some are nothing without one: nesting leaves them out, and knows
	// which end tag goes with them.
	p.AllowNoAttrs().OnElements("label", "area", "bdo", "data", "map", "rtc", "a", "image-component", "img", "input", "mention-component")
	p.AllowAttrs("href", "target", "rel").OnElements("a")
	p.AllowAttrs("width", "height", "aspectratio", "src", "alignment", "status", "alt", "title").OnElements("image-component", "img")
	p.AllowAttrs("entity_identifier", "entity_name").OnElements("mention-component")
	p.AllowAttrs("colspan", "rowspan", "colwidth", "background", "textcolor").OnElements("th", "td")
	p.AllowAttrs("background", "textcolor").OnElements("tr")
	p.AllowAttrs("language").OnElements("pre", "code")
	p.AllowAttrs("spellcheck").OnElements("code")
	p.AllowAttrs("checked").OnElements("input")
	p.AllowAttrs("style").Globally() // whatever is in it: permittedStyles takes out the rest
	p.RequireParseableURLs(true)
	p.AllowRelativeURLs(true)
	p.AllowURLSchemes("http", "https", "mailto", "tel")
	return p
}

// safeURL also covers URL-bearing attributes not recognized by bluemonday.
func safeURL(value string) (string, bool) {
	value = strings.TrimSpace(value)
	if strings.ContainsAny(value, `"'<>\`) {
		return "", false
	}
	for _, r := range value {
		if unicode.IsControl(r) || unicode.IsSpace(r) {
			return "", false
		}
	}
	parsed, err := url.Parse(value)
	if err != nil {
		return "", false
	}
	switch strings.ToLower(parsed.Scheme) {
	case "", "http", "https", "mailto", "tel":
	default:
		return "", false
	}
	value = parsed.String()
	return value, stillURL(value)
}

// stillURL reports whether a URL that url.URL wrote reads as the same again:
// "#" comes to nothing, and "%2F/é" to "//%C3%A9", whose path is a host.
func stillURL(value string) bool {
	parsed, err := url.Parse(value)
	return value != "" && err == nil && parsed.String() == value
}

// maxColor is how long the value of such an attribute may be. No color is that
// long, and the editor writes a text's colors anew in every block.
const maxColor = 64

func editorColorAttribute(tag, key string) bool {
	return key == "data-text-color" || key == "data-background-color" || ((tag == "tr" || tag == "td" || tag == "th") && (key == "background" || key == "textcolor"))
}
