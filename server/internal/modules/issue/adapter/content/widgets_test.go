package content

import (
	"math/rand/v2"
	"slices"
	"strings"
	"testing"

	"golang.org/x/net/html"
)

const callout, image = `<div data-block-type="callout-component">`, `<img src="/a.png">`

// kinds are a widget of each kind, and what stays of one that is too many.
var kinds = []struct{ name, widget, left string }{
	{"an image of another writer", image, ``},
	{"a code block", `<pre><code>x</code></pre>`, `<code>x</code>`},
	{"an uploaded image", `<image-component src="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"></image-component>`, ``},
	{"a mention", `<mention-component entity_name="user_mention" entity_identifier="11111111-1111-4111-8111-111111111111"></mention-component>`, ``},
	{"a callout", callout + `<p>x</p></div>`, `<p>x</p>`},
}

// ofEachKind is a widget of each.
func ofEachKind() (all string) {
	for _, kind := range kinds {
		all += kind.widget
	}
	return all
}

// The first maxWidgets stay as they stand, whether of one kind or of all. Of
// those after them, only what is in them stays.
func TestWidgetsLeftOut(t *testing.T) {
	for _, kind := range kinds {
		for name, kept := range map[string]string{
			"after its own kind": strings.Repeat(kind.widget, maxWidgets),
			"after all kinds":    strings.Repeat(ofEachKind(), maxWidgets/len(kinds)),
		} {
			if got := NewSanitizer().Clean(kept).HTML; got != kept {
				t.Errorf("%s, %s: %d widgets changed", kind.name, name, maxWidgets)
			}
			body := kept + `<p>a</p>` + kind.widget + `<p>b</p>` + kind.widget
			want := kept + `<p>a</p>` + kind.left + `<p>b</p>` + kind.left
			if got := NewSanitizer().Clean(body).HTML; got != want {
				t.Errorf("%s, %s: two more than %d are\n%s\nwant\n%s", kind.name, name, maxWidgets, strings.TrimPrefix(got, kept), strings.TrimPrefix(want, kept))
			}
		}
	}
}

func TestWidgetsInOneAnother(t *testing.T) {
	full, one := strings.Repeat(image, maxWidgets), strings.Repeat(image, maxWidgets-1)
	for _, tc := range []struct{ name, input, want string }{
		{"those in the last one go", one + callout + `<pre>a</pre><img src="/b"><p>b</p></div>c`, one + callout + `a<p>b</p></div>c`},
		{"those in one that goes do too", full + callout + callout + `<pre>a</pre></div>b</div>c`, full + `abc`},
		{"an end tag goes with its own start tag", full + `<div>` + callout + `<div>a</div>b</div>c</div>d`, full + `<div><div>a</div>bc</div>d`},
		{"and so where one that stays is around it", one + callout + callout + `a</div>b</div>c`, one + callout + `ab</div>c`},
		{"one without an end tag goes too", full + `<pre>a<p>b</p>`, full + `a<p>b</p>`},
		{"so do those closed by a slash", full + `<pre/>a<image-component src="/b"/>b`, full + `ab`},
	} {
		if got := NewSanitizer().Clean(tc.input).HTML; got != tc.want {
			t.Errorf("%s: without the first images\ngot  %s\nwant %s", tc.name, strings.ReplaceAll(got, image, ""), strings.ReplaceAll(tc.want, image, ""))
		}
	}
}

// Only what the editor makes a widget, and what stays of a body anyway, takes
// up room.
func TestWhatIsNoWidget(t *testing.T) {
	widgets := strings.Repeat(`<pre>x</pre>`, maxWidgets)
	deep := func(in string) string {
		return strings.Repeat(`<div>`, maxOpen) + in + strings.Repeat(`</div>`, maxOpen)
	}
	for _, tc := range []struct{ name, input, want string }{
		{"other elements", strings.Repeat(`<div data-block-type="Callout-Component"><p><code>y</code></p></div>`, maxWidgets), strings.Repeat(`<div data-block-type="Callout-Component"><p><code>y</code></p></div>`, maxWidgets)},
		{"those that are nothing without an attribute", strings.Repeat(`<img><image-component/><mention-component>y</mention-component>`, maxWidgets), strings.Repeat(`y`, maxWidgets)},
		{"those too deep in others", deep(widgets), deep(strings.Repeat(`x`, maxWidgets))},
	} {
		if got := NewSanitizer().Clean(tc.input + widgets).HTML; got != tc.want+widgets {
			t.Errorf("%s: %d code blocks after them stay, want all %d", tc.name, strings.Count(got, `<pre>`), maxWidgets)
		}
	}
}

// Whom a body mentions and which images it shows is read from what stays of
// it, and so are its words.
func TestWidgetsLeftOutAreNotRead(t *testing.T) {
	got := NewSanitizer().Clean(strings.Repeat(`<pre>x</pre>`, maxWidgets) + ofEachKind())
	if len(got.MentionIDs) != 0 || len(got.ImageIDs) != 0 || got.HasImage {
		t.Errorf("mentions %v, images %v, an image: %v; want none", got.MentionIDs, got.ImageIDs, got.HasImage)
	}
	if words := len(strings.Fields(got.Text)); words != maxWidgets+2 {
		t.Errorf("%d words, want all %d", words, maxWidgets+2)
	}
}

// drawn is how many elements of a body the editor has React draw, by the rules
// that it reads them by.
func drawn(t *testing.T, body string) (n int) {
	t.Helper()
	for element := range parsed(t, body).Descendants() {
		switch {
		case element.Type != html.ElementNode:
		case slices.Contains(strings.Fields("img pre image-component mention-component"), element.Data),
			element.Data == "div" && slices.Contains(element.Attr, html.Attribute{Key: "data-block-type", Val: "callout-component"}):
			n++
		}
	}
	return n
}

// Whatever comes where the last ones fit, no more than maxWidgets stay, no text
// goes, and cleaning again changes nothing.
func TestRandomWidgets(t *testing.T) {
	sanitizer, r, full := NewSanitizer(), rand.New(rand.NewPCG(21, 22)), 0
	pieces := []string{
		image, `<img>`, `<pre>`, `<pre id="a">`, `<pre/>`, `</pre>`, `<image-component src="/a">`, `<image-component>`, `</image-component>`,
		`<mention-component entity_name="a">`, `<mention-component/>`, `</mention-component>`, callout, callout, `<div>`, `</div>`, `</div>`,
		`<p>`, `</p>`, `<b>`, `</b>`, `<a href="/a">`, `</a>`, `<ul><li>`, `</ul>`, `<table><tr><td>`, `</td>`, `<td>`, `</table>`, `<table>`, `x`, `x`, ` `, "\n",
	}
	for i := range 300 {
		var tail strings.Builder
		for range r.IntN(60) {
			tail.WriteString(pieces[r.IntN(len(pieces))])
		}
		once := sanitizer.Clean(strings.Repeat(image, maxWidgets-r.IntN(6)) + tail.String())
		widgets := drawn(t, once.HTML)
		if widgets > maxWidgets {
			t.Fatalf("body %d: %d widgets, want %d at most\nafter the first images %q", i, widgets, maxWidgets, tail.String())
		}
		if widgets == maxWidgets {
			full++
		}
		if got, want := strings.Count(once.Text, "x"), strings.Count(tail.String(), "x"); got != want {
			t.Fatalf("body %d: %d words, want all %d\nafter the first images %q", i, got, want, tail.String())
		}
		twice := sanitizer.Clean(once.HTML)
		if twice.HTML != once.HTML || twice.Text != once.Text || !slices.Equal(twice.ImageIDs, once.ImageIDs) || twice.HasImage != once.HasImage {
			t.Fatalf("body %d: cleaning again changed it\nafter the first images %q", i, tail.String())
		}
	}
	if full < 200 {
		t.Errorf("only %d bodies are full: this proves little", full)
	}
}
