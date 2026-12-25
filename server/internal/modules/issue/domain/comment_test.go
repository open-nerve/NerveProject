package domain_test

import (
	"errors"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// A comment has at most 500,000 characters, however many bytes they take,
// and no NUL.
func TestCheckCommentHTML(t *testing.T) {
	if err := domain.CheckCommentHTML(strings.Repeat("界", 500000)); err != nil {
		t.Fatal(err)
	}
	for html, code := range map[string]string{strings.Repeat("界", 500001): shared.FieldTooLong, "<p>\x00</p>": shared.FieldInvalidFormat} {
		var se *shared.Error
		if err := domain.CheckCommentHTML(html); !errors.As(err, &se) || len(se.Fields) != 1 || se.Fields[0].Field != "comment_html" || se.Fields[0].Code != code {
			t.Errorf("CheckCommentHTML of %d bytes = %v, want comment_html %s", len(html), err, code)
		}
	}
}
