package domain_test

import (
	_ "embed"
	"errors"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The codes of every emoji that the web's picker offers, skin tones and all,
// each as the picker writes it: emojibase-data's en/data.json, 15.3.2.
//
//go:embed resources/picker-reactions.txt
var pickerReactions string

// Each emoji of the picker's is stored as the picker writes it, and so is
// the same emoji written without its variation selectors, as another program
// may write it.
func TestAReactionIsStoredAsThePickerWritesIt(t *testing.T) {
	bare := 0
	for _, picked := range strings.Fields(pickerReactions) {
		without := strings.ReplaceAll(picked, "-65039", "")
		if without != picked {
			bare++
		}
		for _, given := range []string{picked, without} {
			if got, err := domain.ParseReaction(given); err != nil || got != picked {
				t.Errorf("ParseReaction(%s) = %s, %v; want %s", given, got, err, picked)
			}
		}
	}
	if bare != 1312 {
		t.Errorf("%d of the picker's emoji have a variation selector, want the 1312 of its data", bare)
	}
}

// A code of the form is taken, an emoji's or not: 1 to 16 numbers of 1 to 7
// digits. It is stored without the zeros and the selectors that say nothing;
// one that its stored spelling would leave without a number, or with too
// many, stays as given. Any other is refused at reaction.
func TestParseReaction(t *testing.T) {
	arrows := strings.Repeat("8596-", 15) + "8596" // 16 characters that would each have a selector
	for given, want := range map[string]string{"0128077": "128077-65039", "10084": "10084-65039", "65": "65", "65-65039": "65", "0": "0",
		"9999999": "9999999", "128077-65039-127997": "128077-127997", "65039": "65039", arrows: arrows,
		strings.Repeat("1234567-", 15) + "1234567": strings.Repeat("1234567-", 15) + "1234567"} {
		if got, err := domain.ParseReaction(given); err != nil || got != want {
			t.Errorf("ParseReaction(%s) = %s, %v; want %s", given, got, err, want)
		}
	}
	for _, s := range []string{"", "-1", "12345678", strings.Repeat("1-", 16) + "1", "1--2", "1-", "❤️", strings.Repeat("1234567-", 16) + "1"} {
		var e *shared.Error
		if _, err := domain.ParseReaction(s); !errors.As(err, &e) || len(e.Fields) != 1 || e.Fields[0].Field != "reaction" {
			t.Fatalf("accepted invalid reaction %q: %v", s, err)
		}
	}
}
