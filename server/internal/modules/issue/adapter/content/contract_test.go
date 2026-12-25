package content

import (
	"fmt"
	"regexp"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
)

// richTextGuide is the section of the contract's general description that
// tells the author of a program how to write a body.
func richTextGuide(t *testing.T) string {
	t.Helper()
	_, guide, found := strings.Cut(apitest.Load(t).Texts(t)["/info/description"], "\n## Rich text\n")
	if !found {
		t.Fatal("the general description has no section on rich text")
	}
	guide, _, _ = strings.Cut(guide, "\n## ")
	return guide
}

// A program sends the HTML that the contract shows with ids of its own. It is
// stored as it stands, and its image and its mention are read as such.
func TestCleanKeepsTheContractsExample(t *testing.T) {
	shown := regexp.MustCompile("(?s)```html\n(.+?)\n```").FindAllStringSubmatch(richTextGuide(t), -1)
	if len(shown) != 1 {
		t.Fatalf("the contract shows %d bodies, want 1", len(shown))
	}
	example := shown[0][1]
	got := NewSanitizer().Clean(example)
	if got.HTML != example {
		t.Errorf("the contract's example is stored as\n%s\nwant it as it stands\n%s", got.HTML, example)
	}
	if len(got.ImageIDs) != 1 || len(got.MentionIDs) != 1 {
		t.Errorf("images %v and mentions %v of the contract's example, want one of each", got.ImageIDs, got.MentionIDs)
	}
}

func TestTheContractNamesTheLimitsOfABody(t *testing.T) {
	guide := strings.Join(strings.Fields(richTextGuide(t)), " ")
	for _, limit := range []string{
		fmt.Sprintf("`colspan` up to %d", maxColspan),
		fmt.Sprintf("more than %d deep", maxOpen),
		fmt.Sprintf("the first %d stay", maxWidgets),
		fmt.Sprintf("after %d rows", maxRows),
	} {
		if !strings.Contains(guide, limit) {
			t.Errorf("the contract does not say %q", limit)
		}
	}
}
