package domain

import (
	"testing"
	"uuid"
)

func TestRichTextEmptyComment(t *testing.T) {
	for _, tc := range []struct {
		name  string
		value RichText
		empty bool
	}{
		{"empty paragraph", RichText{HTML: "<p></p>"}, true},
		{"text", RichText{Text: "你好"}, false},
		{"mention", RichText{MentionIDs: []uuid.UUID{uuid.NewV7()}}, false},
		{"image", RichText{HasImage: true}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := tc.value.EmptyComment(); got != tc.empty {
				t.Fatalf("EmptyComment=%v want %v", got, tc.empty)
			}
		})
	}
}
