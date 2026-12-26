package content

import (
	"reflect"
	"slices"
	"strings"
	"testing"
	"uuid"

	"golang.org/x/net/html"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

func TestContentIdentity(t *testing.T) {
	sanitizer := NewSanitizer()
	before := sanitizer.Clean(`<h2>Title</h2><ul><li><p><strong>Task</strong> <a href="https://example.test/a">link</a><input type="checkbox"></p></li></ul>`)
	withIDs := sanitizer.Clean(`<h2 data-id="fixed-heading">Title</h2><ul data-id="list" data-tight="true"><li data-id="item"><p data-id="p"><em>Task</em> <a href="https://example.test/a">link</a><input type="checkbox"></p></li></ul>`)
	if !before.Identity.Equal(withIDs.Identity) {
		t.Fatal("block ids or formatting changed identity")
	}
	changedHref := sanitizer.Clean(`<h2>Title</h2><ul><li><p><strong>Task</strong> <a href="https://example.test/b">link</a><input type="checkbox"></p></li></ul>`)
	if before.Identity.Equal(changedHref.Identity) {
		t.Fatal("href change hidden")
	}
	changedChecked := sanitizer.Clean(`<h2>Title</h2><ul><li><p><strong>Task</strong> <a href="https://example.test/a">link</a><input type="checkbox" checked></p></li></ul>`)
	if before.Identity.Equal(changedChecked.Identity) {
		t.Fatal("checked change hidden")
	}
	if before.Text != "Title Task link" {
		t.Fatalf("text=%q", before.Text)
	}
	if got := sanitizer.Clean("<p></p>"); got.Text != "" || !got.EmptyComment() {
		t.Fatalf("empty paragraph=%+v", got)
	}
}

func TestContentIdentityMentions(t *testing.T) {
	input := `<p>` +
		`<mention-component entity_name="user_mention" entity_identifier="11111111-1111-4111-8111-111111111111"></mention-component>` +
		`<mention-component entity_name="project_mention" entity_identifier="22222222-2222-4222-8222-222222222222"></mention-component>` +
		`<mention-component entity_name="user_mention" entity_identifier="invalid"></mention-component>` +
		`<mention-component entity_name="user_mention" entity_identifier="22222222-2222-4222-8222-222222222222"></mention-component>` +
		`<mention-component entity_name="user_mention" entity_identifier="11111111-1111-4111-8111-111111111111"></mention-component></p>`
	got := NewSanitizer().Clean(input)
	want := []uuid.UUID{uuid.MustParse("11111111-1111-4111-8111-111111111111"), uuid.MustParse("22222222-2222-4222-8222-222222222222"), uuid.MustParse("11111111-1111-4111-8111-111111111111")}
	if !reflect.DeepEqual(got.Identity.MentionIDs, want) {
		t.Fatalf("mentions=%v", got.Identity.MentionIDs)
	}
	if !got.HasMention || got.EmptyComment() {
		t.Fatalf("mention content lost: %+v", got)
	}
	for _, html := range []string{`<image-component src="https://example.test/image"></image-component>`, `<img src="https://example.test/image">`} {
		if got := NewSanitizer().Clean(html); !got.HasImage || got.EmptyComment() {
			t.Fatalf("image content lost: %+v", got)
		}
	}
	invalid := NewSanitizer().Clean(`<mention-component entity_name="user_mention" entity_identifier="invalid"></mention-component><mention-component entity_name="project_mention" entity_identifier="11111111-1111-4111-8111-111111111111"></mention-component>`)
	if invalid.HasMention || !invalid.EmptyComment() {
		t.Fatalf("non-user mention treated as content: %+v", invalid)
	}
}

// A comment edit reads the mentions of the body it replaces by cleaning the
// stored body, already clean, again (M7 P1a spec 2.2): that keeps its HTML
// and its mentions, in their order, repetitions included.
func TestContentIdentityMentionsSurviveCleaningAgain(t *testing.T) {
	sanitizer := NewSanitizer()
	bob, walt := "11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"
	mention := func(id string) string {
		return `<mention-component entity_name="user_mention" entity_identifier="` + id + `" id="m" label="Name" style="color:red" onclick="x()">Name</mention-component>`
	}
	for _, input := range []string{
		`<p>Hi ` + mention(walt) + ` and ` + mention(bob) + `</p>` + mention(walt),
		`<ul><li><p><strong>` + mention(bob) + `</strong></p></li></ul><script>` + mention(walt) + `</script><blockquote>` + mention(walt) + `</blockquote>`,
		`<p><mention-component entity_name="project_mention" entity_identifier="` + bob + `"></mention-component>` + mention("invalid") + mention(bob) + `</p>`,
	} {
		once := sanitizer.Clean(input)
		twice := sanitizer.Clean(once.HTML)
		if len(once.Identity.MentionIDs) == 0 || twice.HTML != once.HTML || !reflect.DeepEqual(twice.Identity.MentionIDs, once.Identity.MentionIDs) {
			t.Fatalf("cleaning again changed mentions: %v -> %v\n%q -> %q", once.Identity.MentionIDs, twice.Identity.MentionIDs, once.HTML, twice.HTML)
		}
	}
}

// Every tag the policy permits is in one of these lists: it ends a word on
// either side, or it does not.
const (
	blockTags = `article aside blockquote br caption center dd details div dl dt figcaption figure footer h1 h2 h3 h4 h5 h6 header hgroup hr
		image-component img li nav ol p pre summary table tbody td th thead tr ul`
	inlineTags = `a abbr acronym area b bdi bdo cite code col colgroup data del dfn em i input ins kbd label map mark mention-component q rp rt rtc ruby
		s samp small span strike strong sub sup time tt u var wbr`
)

// The policy's own tables are read, not the list policy.go gives it: a rule
// for a tag's attributes permits the tag too. A pattern would permit tags no
// list can name.
func TestPermittedTagsAreBlockOrInline(t *testing.T) {
	blocks, inlines := strings.Fields(blockTags), strings.Fields(inlineTags)
	policy := reflect.ValueOf(editorPolicy(colorPattern())).Elem()
	table := func(name string) []reflect.Value {
		field := policy.FieldByName(name)
		if !field.IsValid() || field.Kind() != reflect.Map {
			t.Fatalf("bluemonday's Policy has no map %s any more: read what it permits where it keeps it now", name)
		}
		return field.MapKeys()
	}
	if patterns := table("elsMatchingAndAttrs"); len(patterns) != 0 {
		t.Errorf("the policy permits tags by %d patterns, want none", len(patterns))
	}
	if len(separators) != len(blocks) {
		t.Errorf("%d separators, the block list has %d", len(separators), len(blocks))
	}
	permitted := table("elsAndAttrs")
	if len(permitted) == 0 || permitted[0].Kind() != reflect.String {
		t.Fatal("bluemonday's Policy no longer keeps the permitted tags by name in elsAndAttrs")
	}
	if len(permitted) != len(blocks)+len(inlines) {
		t.Errorf("the policy permits %d tags, the lists have %d", len(permitted), len(blocks)+len(inlines))
	}
	for _, key := range permitted {
		tag := key.String()
		block, inline := slices.Contains(blocks, tag), slices.Contains(inlines, tag)
		if block == inline {
			t.Errorf("%s: in the block list %v, in the inline list %v; want one of them", tag, block, inline)
		}
		if separators[tag] != block {
			t.Errorf("%s: separates=%v want %v", tag, separators[tag], block)
		}
	}
}

func TestTextSeparatesBlocks(t *testing.T) {
	sanitizer := NewSanitizer()
	text := func(tag string) string {
		start, end := `<`+tag+` title="t">`, `</`+tag+`>`
		if voidElements[tag] {
			end = start
		}
		return sanitizer.Clean(`a` + start + `b` + end + `c`).Text
	}
	for _, tag := range strings.Fields(blockTags) {
		switch tag {
		case "table", "caption", "tbody", "td", "th", "thead", "tr":
			continue // Text goes in a cell, and a cell in a table: together below.
		}
		if got := text(tag); got != "a b c" {
			t.Errorf("%s: text=%q want three words", tag, got)
		}
	}
	for _, tag := range strings.Fields(inlineTags) {
		if got := text(tag); got != "abc" {
			t.Errorf("%s: text=%q want one word", tag, got)
		}
	}
	for _, tc := range []struct{ name, input, want string }{
		{"line break", `<p>a<br>b<br/>c</p>`, "a b c"},
		{"rule", `a<hr>b`, "a b"},
		{"image", `<p>a<image-component src="https://example.test/a"></image-component>b<img src="https://example.test/b">c</p>`, "a b c"},
		{"ruby", `<ruby>a<rp>(</rp><rt>b</rt><rp>)</rp></ruby>c`, "a(b)c"},
		{"table", `x<table><caption>a</caption><thead><tr><th>b</th><th>c</th></tr></thead><tbody><tr><td>d</td><td>e</td></tr></tbody></table>f`, "x a b c d e f"},
		{"nested list", `<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>`, "a b c"},
		{"end tags left out", `<p>a<p>b<ul><li>c<li>d</ul>`, "a b c d"},
		{"stray end tag", `<p>a</div>b</p>`, "ab"},
		{"text moved out of a table", `<table><tr><td>b</td></tr>a</table>`, "a b"},
		{"preformatted", "<pre><code>a\n\tb</code></pre>c", "a b c"},
		{"white space around blocks", "\n<p> a </p>\n\n<p>&nbsp;b</p>\n", "a b"},
	} {
		if got := sanitizer.Clean(tc.input); got.Text != tc.want || got.Identity.Text != tc.want {
			t.Errorf("%s: text=%q identity text=%q want %q", tc.name, got.Text, got.Identity.Text, tc.want)
		}
	}
}

// The editor writes back what it opens without the white space between blocks,
// each block with an id and its text in a paragraph: that is no change of the
// content, while a space more or less within a block is one.
func TestTextIdentitySkipActivity(t *testing.T) {
	sanitizer := NewSanitizer()
	for _, tc := range []struct {
		name, before, after string
		changed             bool
	}{
		{"paragraphs", "<p>a</p>\n<p>b</p>", `<p data-id="1">a</p><p data-id="2">b</p>`, false},
		{"list", "<h2>a</h2>\n<ul>\n<li>b</li>\n<li>c</li>\n</ul>", `<h2 data-id="1">a</h2><ul data-id="2" data-tight="true"><li data-id="3"><p data-id="4">b</p></li><li data-id="5"><p data-id="6">c</p></li></ul>`, false},
		{"table", "<table>\n<tr>\n<td>a</td>\n<td>b</td>\n</tr>\n</table>", `<table data-id="1"><tbody><tr><td colspan="1"><p data-id="2">a</p></td><td colspan="1"><p data-id="3">b</p></td></tr></tbody></table>`, false},
		{"code block", "<pre><code>a\nb\n</code></pre>\n<p>c</p>", "<pre data-id=\"1\"><code>a\nb</code></pre><p data-id=\"2\">c</p>", false},
		{"image within text", `<p>a<img src="https://example.test/a">b</p>`, `<p data-id="1">a</p><img src="https://example.test/a"><p data-id="2">b</p>`, false},
		{"words joined", `<p>a <strong>b</strong></p>`, `<p data-id="1">a<strong>b</strong></p>`, true},
		{"blocks joined", `<p>a</p><p>b</p>`, `<p data-id="1">ab</p>`, true},
	} {
		if got := domain.CompareDescription(sanitizer.Clean(tc.before), sanitizer.Clean(tc.after), true); got.Changed != tc.changed {
			t.Errorf("%s: changed=%v want %v", tc.name, got.Changed, tc.changed)
		}
	}
}

// The parser refuses a body nested this deep, so its mentions, links, images
// and checkboxes are not read: a save may still not hide a change to them.
func TestContentIdentityBeyondParserDepth(t *testing.T) {
	sanitizer := NewSanitizer()
	nested := func(content string) domain.RichText {
		return sanitizer.Clean(strings.Repeat("<div>", 600) + content + strings.Repeat("</div>", 600))
	}
	before := nested(`<p>a &amp; <b>b</b>c</p><p><a href="https://example.test/a">d</a></p>`)
	if before.Text != "a & bc d" || before.Identity.Text != before.Text || before.EmptyComment() {
		t.Fatalf("text=%q identity text=%q", before.Text, before.Identity.Text)
	}
	if !before.Identity.Equal(sanitizer.Clean(before.HTML).Identity) {
		t.Fatal("cleaning again changed the identity")
	}
	if before.Identity.Equal(nested(`<p>a &amp; <b>b</b>c</p><p><a href="https://example.test/b">d</a></p>`).Identity) {
		t.Fatal("href change hidden")
	}
	if shown := sanitizer.Clean(html.EscapeString(before.HTML)); shown.Identity.Equal(before.Identity) {
		t.Fatal("a body whose text is this one's source has its identity")
	}
}
