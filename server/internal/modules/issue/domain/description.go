package domain

import (
	"unicode/utf8"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

const defaultDescriptionHTML = "<p></p>"
const maxDescription = 500000

func checkDescription(html *string) *shared.FieldError {
	if html != nil && utf8.RuneCountInString(*html) > maxDescription {
		return &shared.FieldError{Field: "description_html", Code: shared.FieldTooLong, Message: "must be at most 500000 characters"}
	}
	return nil
}
