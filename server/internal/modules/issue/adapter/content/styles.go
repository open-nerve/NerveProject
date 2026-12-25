package content

import (
	"regexp"
	"strings"
)

// The values a style may give. The attributes that the editor turns into CSS
// have the same colors.
var (
	alignments = regexp.MustCompile(`(?i)^(left|right|center|justify)$`)
	colors     = regexp.MustCompile(`(?i)^(#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|[a-z]+|rgba?\([0-9.,% /]+\)|hsla?\([0-9.,% /]+\))$`)
	widths     = regexp.MustCompile(`(?i)^([0-9]+(\.[0-9]+)?(px|%)|auto)$`)
)

// permittedStyle reports whether a tag's style may give a property, in lower
// case, a value.
func permittedStyle(tag, property, value string) bool {
	switch property {
	case "text-align":
		return alignments.MatchString(value)
	case "color", "background-color":
		return colors.MatchString(value)
	case "width", "min-width":
		return (tag == "table" || tag == "col" || tag == "td" || tag == "th") && widths.MatchString(value)
	}
	return false
}

// permittedStyles are the permitted declarations of a tag's style, in their
// order, each written anew from its property and its value. This is no CSS
// parser and need not be one: a declaration with more in it than the editor
// writes, a function, a comment, an escape or "!important", is not permitted,
// and is left out by itself. bluemonday's own rules for styles do parse CSS,
// in time that grows with the square of its length.
func permittedStyles(tag, declarations string) string {
	var kept []string
	for declaration := range strings.SplitSeq(declarations, ";") {
		property, value, _ := strings.Cut(declaration, ":")
		property, value = strings.ToLower(strings.TrimSpace(property)), strings.TrimSpace(value)
		if permittedStyle(tag, property, value) {
			kept = append(kept, property+": "+value)
		}
	}
	return strings.Join(kept, "; ")
}
