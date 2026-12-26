package content

import (
	"encoding/json"
	"os"
	"reflect"
	"testing"
)

type editorFixture struct {
	Name         string   `json:"name"`
	Input        string   `json:"input"`
	Sanitized    string   `json:"sanitized"`
	Reserialized string   `json:"reserialized"`
	Resanitized  string   `json:"resanitized"`
	Text         string   `json:"expected_text"`
	Mentions     []string `json:"expected_mentions"`
}

func TestCleanEditorHTML(t *testing.T) {
	data, err := os.ReadFile("../../../../../../api/testdata/issue-richtext.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixtures struct {
		Cases []editorFixture `json:"cases"`
	}
	if err = json.Unmarshal(data, &fixtures); err != nil {
		t.Fatal(err)
	}
	sanitizer := NewSanitizer()
	for _, tc := range fixtures.Cases {
		t.Run(tc.Name, func(t *testing.T) {
			for _, edge := range []struct{ input, want string }{{tc.Input, tc.Sanitized}, {tc.Reserialized, tc.Resanitized}} {
				got := sanitizer.Clean(edge.input)
				if got.HTML != edge.want {
					t.Errorf("HTML\ngot  %s\nwant %s", got.HTML, edge.want)
				}
				if got.Text != tc.Text {
					t.Errorf("text=%q want %q", got.Text, tc.Text)
				}
				mentions := make([]string, 0, len(got.MentionIDs))
				for _, id := range got.MentionIDs {
					mentions = append(mentions, id.String())
				}
				if !reflect.DeepEqual(mentions, tc.Mentions) {
					t.Errorf("mentions=%v want %v", mentions, tc.Mentions)
				}
			}
		})
	}
}

func TestCleanUnsafeHTML(t *testing.T) {
	const tags, escaped = `</icon><img src=x onerror=boom>`, `&lt;/icon&gt;&lt;img src=x onerror=boom&gt;`
	for _, tc := range []struct{ name, input, want string }{
		{"tags in a value", `<div data-icon-name="` + tags + `"><p>Note</p></div>`, `<div data-icon-name="` + escaped + `"><p>Note</p></div>`},
		{"tags in a value in single quotes", `<div data-icon-name='` + tags + `'><p>Note</p></div>`, `<div data-icon-name="` + escaped + `"><p>Note</p></div>`},
		{"tags in a value without quotes, which the first of them ends", `<div data-icon-name=` + tags + `<p>Note</p></div>`, `<div data-icon-name="&lt;/icon"><img src="x"><p>Note</p></div>`},
		{"tags in a value that never ends", `<p>Note</p><div data-icon-name="` + tags + `<p>x</p></div>`, `<p>Note</p>`},
		{"event", `<p onerror="alert(1)">safe</p>`, `<p>safe</p>`},
		{"script", `<script>alert(1)</script><p>safe</p>`, `<p>safe</p>`},
		{"javascript link", `<a href="javascript:alert(1)">safe</a>`, `safe`},
		{"dangerous CSS", `<p style="background-image:url(javascript:alert(1)); color:expression(alert(1)); position:fixed">safe</p>`, `<p>safe</p>`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := NewSanitizer().Clean(tc.input).HTML; got != tc.want {
				t.Fatalf("got %s want %s", got, tc.want)
			}
		})
	}
}

// To HTML's parser, this one end tag is a line break, and to all that reads a
// body here.
func TestCleanLineBreaks(t *testing.T) {
	const input, want = `<p>a</br>b</BR title="t">c<br></br>d</p>`, `<p>a<br>b<br>c<br><br>d</p>`
	if got := NewSanitizer().Clean(input); got.HTML != want || got.Text != "a b c d" {
		t.Errorf("got %s and %q, want %s", got.HTML, got.Text, want)
	}
}

// HTML ignores the slash that closes a start tag on an element that may have
// content: a browser reads what follows it as that element's children, and the
// editor then drops them. Only the void elements keep it.
func TestCleanSelfClosingTags(t *testing.T) {
	const mention = `<mention-component entity_name="user_mention" entity_identifier="11111111-1111-4111-8111-111111111111"`
	const image = `<image-component src="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"`
	for _, tc := range []struct{ name, input, want string }{
		{"mention", `<p>hi ` + mention + ` /> rest of text</p><p>next</p>`, `<p>hi ` + mention + `></mention-component> rest of text</p><p>next</p>`},
		{"image", image + `/><p>next</p>`, image + `></image-component><p>next</p>`},
		{"image after one that is left out", `<image-component src="javascript:alert(1)">` + image + `/><p>next</p>`, image + `></image-component><p>next</p>`},
		{"image after one without attributes", `<image-component>` + image + `></image-component><p>next</p>`, image + `></image-component><p>next</p>`},
		{"attribute removed", `<image-component width="10" src="javascript:alert(1)"/>next`, `<image-component width="10"></image-component>next`},
		{"standard elements", `<p/><strong/>next`, `<p></p><strong></strong>next`},
		{"void elements", `a<br/>b<hr/><input type="checkbox"/><img src="https://example.test/a"/>c<wbr/><map><area/></map><table><colgroup><col/></colgroup></table>`, `a<br/>b<hr/><input type="checkbox"/><img src="https://example.test/a"/>c<wbr/><map><area/></map><table><colgroup><col/></colgroup></table>`},
		{"slash in an unquoted value", `<p title=a/>next</p>`, `<p title="a/">next</p>`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := NewSanitizer().Clean(tc.input)
			if got.HTML != tc.want {
				t.Fatalf("got %s want %s", got.HTML, tc.want)
			}
			if again := NewSanitizer().Clean(got.HTML); again.HTML != got.HTML {
				t.Fatalf("cleaning again changed %s to %s", got.HTML, again.HTML)
			}
		})
	}
}
