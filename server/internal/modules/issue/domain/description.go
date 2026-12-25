package domain

import (
	"unicode/utf8"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

const defaultDescriptionHTML = "<p></p>"

// maxRichText is the length of a description or a comment, in characters,
// as a request gives it.
const maxRichText = 500000

func checkDescription(html *string) *shared.FieldError {
	if html == nil {
		return nil
	}
	return checkRichText("description_html", *html)
}

// checkRichText checks the HTML a request gives, before it is cleaned.
func checkRichText(field, html string) *shared.FieldError {
	if utf8.RuneCountInString(html) > maxRichText {
		return &shared.FieldError{Field: field, Code: shared.FieldTooLong, Message: "must be at most 500000 characters"}
	}
	return shared.CheckText(field, html)
}
