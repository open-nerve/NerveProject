package content

import (
	"reflect"
	"slices"
	"strings"
	"testing"
	"uuid"
)

func TestMentions(t *testing.T) {
	input := `<p>` +
		`<mention-component entity_name="user_mention" entity_identifier="11111111-1111-4111-8111-111111111111"></mention-component>` +
		`<mention-component entity_name="project_mention" entity_identifier="22222222-2222-4222-8222-222222222222"></mention-component>` +
		`<mention-component entity_name="user_mention" entity_identifier="invalid"></mention-component>` +
		`<mention-component entity_name="user_mention" entity_identifier="22222222-2222-4222-8222-222222222222"></mention-component>` +
		`<mention-component entity_name="user_mention" entity_identifier="11111111-1111-4111-8111-111111111111"></mention-component></p>`
	got := NewSanitizer().Clean(input)
	want := []uuid.UUID{uuid.MustParse("11111111-1111-4111-8111-111111111111"), uuid.MustParse("22222222-2222-4222-8222-222222222222"), uuid.MustParse("11111111-1111-4111-8111-111111111111")}
	if !slices.Equal(got.MentionIDs, want) || got.EmptyComment() {
		t.Fatalf("mentions=%v want %v, empty=%v", got.MentionIDs, want, got.EmptyComment())
	}
	invalid := NewSanitizer().Clean(`<mention-component entity_name="user_mention" entity_identifier="invalid"></mention-component><mention-component entity_name="project_mention" entity_identifier="11111111-1111-4111-8111-111111111111"></mention-component>`)
	if len(invalid.MentionIDs) != 0 || !invalid.EmptyComment() {
		t.Fatalf("non-user mention treated as content: %+v", invalid)
	}
}

// The assets a body shows are those the editor's own images name, by an id
// written as the server writes one, in the order of the body, one shown
// twice twice. Any other source, and an img whatever its source, is an image
// that shows none.
func TestImages(t *testing.T) {
	const a, b, zero = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "00000000-0000-0000-0000-000000000000"
	image := func(source string) string {
		return `<image-component width="10" src="` + source + `"></image-component>`
	}
	for _, tc := range []struct {
		name, html string
		ids        []string
		none       bool // no image at all
	}{
		{"in order, repeated", image(b) + image(a) + image(b), []string{b, a, b}, false},
		{"among others", `<img src="` + a + `"><p>` + image(b) + `</p><img src="https://example.test/a">`, []string{b}, false},
		{"white space around the id", image(" " + a + " "), []string{a}, false},
		{"the zero id", image(zero), []string{zero}, false},
		{"upper case", image("AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA"), nil, false},
		{"without hyphens", image("aaaaaaaaaaaa4aaa8aaaaaaaaaaaaaaa"), nil, false},
		{"in braces", image("{" + a + "}"), nil, false},
		{"as a URN", image("urn:uuid:" + a), nil, false},
		{"in a path", image("/" + a), nil, false},
		{"with a query", image(a + "?x=1"), nil, false},
		{"remote", image("https://example.test/" + a), nil, false},
		{"unsafe", image("javascript:alert(1)"), nil, false},
		{"empty", image(""), nil, false},
		{"without a source", `<image-component width="10"></image-component>`, nil, false},
		{"an img", `<img src="` + a + `">`, nil, false},
		{"an img without a source", `<img alt="a">`, nil, false},
		{"no image", `<p></p>`, nil, true},
	} {
		got := NewSanitizer().Clean(tc.html)
		var ids []string
		for _, id := range got.ImageIDs {
			ids = append(ids, id.String())
		}
		if !slices.Equal(ids, tc.ids) || got.HasImage == tc.none || got.EmptyComment() != tc.none {
			t.Errorf("%s: assets=%v want %v, image=%v, empty=%v; clean=%q", tc.name, ids, tc.ids, got.HasImage, got.EmptyComment(), got.HTML)
		}
	}
}

// A comment edit reads the mentions of the body it replaces by cleaning the
// stored body again (M7 P1a spec 2.2). A body cleaned by these rules keeps its
// HTML and its mentions, in their order, repetitions included.
func TestMentionsSurviveCleaningAgain(t *testing.T) {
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
		if len(once.MentionIDs) == 0 || twice.HTML != once.HTML || !slices.Equal(twice.MentionIDs, once.MentionIDs) {
			t.Fatalf("cleaning again changed mentions: %v -> %v\n%q -> %q", once.MentionIDs, twice.MentionIDs, once.HTML, twice.HTML)
		}
	}
}

// Every tag the policy permits is in one of these lists: it ends a word on
// either side, or it does not.
const (
	blockTags = `article aside blockquote br caption center dd details div dl dt figcaption figure footer h1 h2 h3 h4 h5 h6 header hgroup hr
		image-component img li nav ol p pre summary table tbody td th thead tr ul`
	inlineTags = `a abbr acronym area b bdo cite code col colgroup data del dfn em i input ins kbd label map mark mention-component q rp rt rtc ruby
		s samp small span strike strong sub sup time tt u var wbr`
)

// The policy's own tables are read, not the list policy.go gives it: a rule
// for a tag's attributes permits the tag too. A pattern would permit tags no
// list can name.
func TestPermittedTagsAreBlockOrInline(t *testing.T) {
	blocks, inlines := strings.Fields(blockTags), strings.Fields(inlineTags)
	policy := reflect.ValueOf(editorPolicy()).Elem()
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
		t.Fatalf("bluemonday's Policy no longer keeps the permitted tags by name in elsAndAttrs: len(permitted) = %d", len(permitted))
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
		{"stray end tag", `<p>a</div>b</p>`, "a b"},
		{"text outside a table's cells", `<table><tr><td>b</td></tr>a</table>`, "b a"},
		{"preformatted", "<pre><code>a\n\tb</code></pre>c", "a b c"},
		{"white space around blocks", "\n<p> a </p>\n\n<p>&nbsp;b</p>\n", "a b"},
	} {
		if got := sanitizer.Clean(tc.input).Text; got != tc.want {
			t.Errorf("%s: text=%q want %q", tc.name, got, tc.want)
		}
	}
}

// Where a body nests too deep, its text is still read, and all that follows is
// as ever.
func TestDeepBodies(t *testing.T) {
	const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
	const after = `<p>a &amp; <b>b</b>c</p><p>d</p><mention-component entity_name="user_mention" entity_identifier="` + id + `"></mention-component><image-component src="` + id + `"></image-component>`
	body := func(deep int) string {
		return strings.Repeat("<div>", deep) + "deep" + strings.Repeat("</div>", deep) + after
	}
	got, ids := NewSanitizer().Clean(body(5000)), []uuid.UUID{uuid.MustParse(id)}
	if got.HTML != body(maxOpen) || got.Text != "deep a & bc d" || !slices.Equal(got.MentionIDs, ids) || !slices.Equal(got.ImageIDs, ids) {
		t.Fatalf("text=%q mentions=%v images=%v, HTML cut to the limit: %v", got.Text, got.MentionIDs, got.ImageIDs, got.HTML == body(maxOpen))
	}
}
