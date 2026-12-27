package domain

import (
	"strconv"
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

// atMostCharacters is what a text longer than limit is told.
func atMostCharacters(limit int) string {
	return "must be at most " + strconv.Itoa(limit) + " characters"
}

// checkRichText checks the HTML a request gives, before it is cleaned.
func checkRichText(field, html string) *shared.FieldError {
	if utf8.RuneCountInString(html) > maxRichText {
		return &shared.FieldError{Field: field, Code: shared.FieldTooLong, Message: atMostCharacters(maxRichText)}
	}
	return shared.CheckText(field, html)
}
