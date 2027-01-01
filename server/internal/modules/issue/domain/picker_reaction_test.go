package domain_test

import (
	"strconv"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

func TestPickerReaction(t *testing.T) {
	// The UI source also lists unpaired regional indicators and standalone
	// skin/hair modifiers. They are not complete picker selections.
	complete, components := 0, 0
	for picked := range strings.FieldsSeq(pickerReactions) {
		var chars []rune
		for n := range strings.SplitSeq(picked, "-") {
			cp, err := strconv.Atoi(n)
			if err != nil {
				t.Fatal("invalid picker table")
			}
			chars = append(chars, rune(cp))
		}
		if len(chars) == 1 && strings.ContainsRune("🇦🇧🇨🇩🇪🇫🇬🇭🇮🇯🇰🇱🇲🇳🇴🇵🇶🇷🇸🇹🇺🇻🇼🇽🇾🇿🏻🏼🏽🏾🏿🦰🦱🦳🦲", chars[0]) {
			if _, err := domain.ParsePickerReaction(string(chars)); err == nil {
				t.Fatal("accepted isolated component", picked)
			}
			components++
			continue
		}
		for _, input := range []string{string(chars), strings.ReplaceAll(string(chars), "\uFE0F", ""), picked} {
			if got, err := domain.ParsePickerReaction(input); err != nil || got != picked {
				t.Fatal("picker canonical form", picked, err)
			}
		}
		complete++
	}
	if complete != 3773 || components != 35 {
		t.Fatal("unexpected picker coverage", complete, components)
	}
	for _, input := range []string{
		"", "A", "中文", "hello👍", "👍👍", "👍 ", "👍\u200d", "\u200d👍", "👍\uFE0F\uFE0F", "🤖🏻",
		"🇦🇦", "👍\uFE0E", "\xff", "-1", "12345678", strings.Repeat("1-", 16) + "1", strings.Repeat("🔥", 17),
	} {
		if _, err := domain.ParsePickerReaction(input); err == nil {
			t.Fatal("invalid picker selection accepted", strconv.QuoteToASCII(input))
		}
	}
	for _, given := range []string{"128077", "0128077", "65", "65039", "0", "9999999", strings.Repeat("1234567-", 15) + "1234567"} {
		a, err := domain.ParsePickerReaction(given)
		b, e := domain.ParseReaction(given)
		if err != nil || e != nil || a != b {
			t.Fatal("changed decimal semantics")
		}
	}
	if _, err := domain.ParseReaction("👍"); err == nil {
		t.Fatal("changed REST code format")
	}
}
