package domain

import (
	_ "embed"
	"strconv"
	"strings"
	"sync"
	"unicode/utf8"
)

// Picker codes shared with the spelling and migration tests. On a picker
// upgrade use the pinned emojibase-data en/data.json in the web app, each
// emoji followed by its skins, decimal code points joined with hyphens.
//
//go:embed resources/picker-reactions.txt
var pickerCodes string

var pickerSet = sync.OnceValue(func() map[string]struct{} {
	set := make(map[string]struct{}, strings.Count(pickerCodes, "\n"))
	for code := range strings.FieldsSeq(pickerCodes) {
		set[code] = struct{}{}
	}
	return set
})

// ParsePickerReaction accepts the native numeric form or a single picker
// emoji. The REST endpoints continue to accept numeric input only.
func ParsePickerReaction(given string) (string, error) {
	code, invalid := ParseReaction(given)
	if invalid == nil || len(given) > 16*utf8.UTFMax || !utf8.ValidString(given) {
		return code, invalid
	}
	chars := []rune(given)
	if len(chars) == 0 || len(chars) > 16 || len(chars) == 1 && pickerComponent(chars[0]) {
		return "", invalid
	}
	points := make([]string, len(chars))
	for i, r := range chars {
		points[i] = strconv.Itoa(int(r))
	}
	code, err := ParseReaction(strings.Join(points, "-"))
	if err != nil {
		return "", invalid
	}
	if _, ok := pickerSet()[code]; !ok {
		return "", invalid
	}
	// Allow omission of VS16 in copied text, never arbitrary insertion
	// of selectors which the numeric normalizer would silently discard.
	for part := range strings.SplitSeq(code, "-") {
		if len(points) > 0 && points[0] == part {
			points = points[1:]
		} else if part != "65039" {
			return "", invalid
		}
	}
	if len(points) != 0 {
		return "", invalid
	}
	return code, nil
}

// Skin/hair modifiers and single regional indicators require a base or pair.
func pickerComponent(r rune) bool {
	return isSkinTone(int(r)) || 0x1F9B0 <= r && r <= 0x1F9B3 || 0x1F1E6 <= r && r <= 0x1F1FF
}
