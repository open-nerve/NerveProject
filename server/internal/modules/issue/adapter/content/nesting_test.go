package content

import (
	"fmt"
	"maps"
	"math/rand/v2"
	"regexp"
	"slices"
	"strings"
	"testing"

	"golang.org/x/net/html"
)

func TestFormattingLeftOut(t *testing.T) {
	const eight = `<a href="/x"><b><code><em><i><s><strong><u>`
	const closed = `</u></strong></s></i></em></code></b></a>`
	in, out := strings.Repeat(`<div>`, 8), strings.Repeat(`</div>`, 8)
	for _, tc := range []struct{ name, input, want string }{
		{"eight at once are kept", `<p>` + eight + `x` + closed + `</p>`, `<p>` + eight + `x` + closed + `</p>`},
		{"the ninth goes with its end tag, its text stays", `<p>` + eight + `a<small title="t">b</small>c` + closed + `d</p>`, `<p>` + eight + `abc` + closed + `d</p>`},
		{"so do those inside it", `<p>` + eight + `<small><tt>x</tt></small>` + closed + `</p>`, `<p>` + eight + `x` + closed + `</p>`},
		{"so does one closed by a slash", eight + `<small/>x` + closed, eight + `x` + closed},
		{"other elements inside are kept", eight + `<small><span title="t">x</span></small>` + closed, eight + `<span title="t">x</span>` + closed},
		{"one closed makes room", eight + `x</u><small>y</small>`, eight + `x</u><small>y</small>`},
		{"none closed, none later is kept", `<p>` + eight + `x</p><p><small>y</small></p>`, `<p>` + eight + `x</p><p>y</p>`},
		{"an end tag is that of the last start tag", `<a>x<a href="/y">y</a>z</a>`, `x<a href="/y">y</a>z`},
		{"of the last still open, that is", `<a>w<a href="/x">x<a>y</a>z</a>w</a>`, `w<a href="/x">xyz</a>w`},
		{"also after two that are left out", `<a>w<a>x<a href="/y">y</a>z</a>w</a>`, `wx<a href="/y">y</a>zw`},
		{"also after one that ends nothing", `<table><td>` + eight + `<tt>v</table><tt>` + in + `w</tt>x` + out + `y</tt>z`, `<table><td>` + eight + `v</table><tt>` + in + `wx` + out + `y</tt>z`},
		{"the fourth of one name", `<b><b><b><b>x</b></b></b></b>y`, `<b><b><b>x</b></b></b>y`},
		{"white space right in a table opens none again", `<p><b>x</p><table> ` + in + `</b>y`, `<p><b>x</p><table> ` + in + `</b>y`},
		{"nor does a hidden input there", `<p><b>x</p><table><input type="Hidden">` + in + `</b>y`, `<p><b>x</p><table><input type="Hidden">` + in + `</b>y`},
		{"but one in a cell does", `<p><b>x</p><table><td><b>x<p></p><input type="hidden">` + in + `</b>y`, `<p><b>x</p><table><td><b>x<p></p><input type="hidden">` + in + `y`},
		{"nor does a line feed alone at the start of a pre", "<p><b>x</p><pre>\n" + in + `</b>y`, "<p><b>x</p><pre>\n" + in + `</b>y`},
		{"but more than that does", "<p><b>x</p><pre>\n\n" + in + `</b>y`, "<p><b>x</p><pre>\n\n" + in + `y`},
		{"and one after an end tag does", "<p><b>x</p><pre></p>\n" + in + `</b>y`, "<p><b>x</p><pre></p>\n" + in + `y`},
		{"and one in an element of the pre does", "<p><b>x</p><pre><div>\n" + in + `</b>y`, "<p><b>x</p><pre><div>\n" + in + `y`},
		{"and two do around a tag left out", "<p><b>x</p><pre>\n<a>\n" + in + `</b>y`, "<p><b>x</p><pre>\n\n" + in + `y`},
	} {
		if got := NewSanitizer().Clean(tc.input).HTML; got != tc.want {
			t.Errorf("%s:\ngot  %s\nwant %s", tc.name, got, tc.want)
		}
	}
}

// Without an attribute, these are nothing to the browser or the editor.
func TestTagsThatNeedAnAttribute(t *testing.T) {
	for _, tag := range strings.Fields("a image-component img input mention-component") {
		for _, attributes := range []string{"", ` src="javascript:x"`, ` onclick="x()"`, `/`, ` onclick="x()" /`} {
			body, want := `<p>x<`+tag+attributes+`>y</p>`, `<p>xy</p>`
			if got := NewSanitizer().Clean(body).HTML; got != want {
				t.Errorf("%s: got %s, want %s", body, got, want)
			}
		}
	}
}

// What people and programs write by mistake is kept too, however often: only
// an element that the browser may still have open takes up room.
func TestFormattingThatEndsIsKept(t *testing.T) {
	for _, piece := range []string{
		`<p><strong>x</strong> <em>y</em></p>`,
		`<strong><p>x</p></strong>`,
		`<strong><p>x</strong></p>`,
		`<p><strong>x</p></strong>`,
		`<strong><em>x</strong></em>`,
		`<a href="/x"><div><p>x</p></div></a>`,
		`<a href="/x"><div><p>x</a></p></div>`,
		`<a id="x">x`, // a link ends where the next begins
		`<ul><li><b>x</b><li><i>y</i></ul>`,
		`<table><tr><td><b>x</b><td><i>y</i></table>`,
		`<b><table><tbody><tr><td>x</td></tr></tbody></table></b>`,
		`<b><div><div><div><div><div><div><p>x</b></p></div></div></div></div></div></div>`,
		`<b><table><div><div><div><div><div><div><div><tr><td>x</table></b>`, // the browser moves these out of the table
		// End tags that HTML lets one leave out.
		`<a href="/x"><table><caption>c<tr><td>x<table><tr><td>y</table></table></a>`,
		`<strong><ul><li>1<li><p>2<li>3<li>4<li>5<li>6<li>7<li>8</ul></strong>`,
		`<strong><p>1<p>2<p>3<p>4<p>5<p>6<p>7<p>8</strong>`,
		`<strong><dl>` + strings.Repeat(`<dt>1<dd><p>2`, 8) + `</dl></strong>`,
		`<strong><dl>` + strings.Repeat(`<dt>1`, 8) + strings.Repeat(`<dd>2`, 8) + `</dl></strong>`,
		`<strong><ruby>1<rp>(<rt>2<rp>)</ruby><ruby>3<rp>(<rt>4<rp>)</ruby><ruby>5<rp>(<rt>6<rp>)</ruby></strong>`,
		// What is left open in a cell ends with it.
		`<table><caption><a href="/x">c<tr><th><b>h</th><td><i>x<tr><td><s>y</table>`,
		`<em><table><tr><td><table><tr><td><b>x</table></table></em>`,
	} {
		body := strings.Repeat(piece, 40)
		if got := NewSanitizer().Clean(body).HTML; got != body {
			t.Errorf("%s, 40 times: got %s", piece, got)
		}
	}
}

// deepest is how many elements a cleaned body may have in one another, with
// html and body around them.
const deepest = maxOpen + maxFormatting + 2

// However a body nests, a browser has only some hundred elements open at once,
// and as many in one another: it takes as much time for each tag as elements
// are open, and past some thousand in one another, the editor cannot open the
// body. All that it says is still there, and cleaning again changes nothing.
func TestCleanedBodiesAreNotDeep(t *testing.T) {
	const times = 2000
	for _, tc := range [][2]string{
		{`<div>`, `</div>`}, {`<blockquote>`, `</blockquote>`}, {`<ul><li>`, `</li></ul>`}, {`<dl><dd>`, `</dl>`}, {`<span>`, `</span>`}, {`<ruby><rt>`, `</ruby>`},
		{`<table><tr><td>`, `</td></tr></table>`}, {`<table><td>`, `</table>`}, {`<table><tbody><tr><th>`, `</th></tr></tbody></table>`}, {`<table><caption>`, `</caption></table>`},
		// Formatting that ends around a block leaves it open, and has the browser move it further in.
		{`<b><div></b>`, `</div>`}, {`<b><ul><li></b>`, `</ul>`}, {`<b><i><blockquote></b></i>`, `</blockquote>`}, {`<b><div><div><div><div><div><div></b>`, ``},
		{`<a href="/x"><div>`, `</div></a>`}, {`<span><b><blockquote></b><table><td>`, `</table></blockquote></span>`},
		// What does not open the b again leaves the rt that follow out of it: they stay open where it ends.
		{"<p><b></p><pre>\n<rt><rt></b>", `</pre>`}, {`<table><td><table><p><b></p><input type="hidden"><rt><rt></b>`, `</table></table>`},
	} {
		start, end := tc[0]+" x ", " y "+tc[1]
		for _, body := range []string{strings.Repeat(start, times), strings.Repeat(start, times) + strings.Repeat(end, times)} {
			if _, err := html.Parse(strings.NewReader(body)); err == nil {
				t.Errorf("%s: the parser reads it before cleaning: this proves nothing", tc[0])
			}
			once := NewSanitizer().Clean(body)
			if got := depth(t, once.HTML); got > deepest {
				t.Errorf("%s: %d elements in one another, want %d at most", tc[0], got, deepest)
			}
			if got, want := len(strings.Fields(once.Text)), strings.Count(body, " x ")+strings.Count(body, " y "); got != want {
				t.Errorf("%s: %d words, want all %d", tc[0], got, want)
			}
			if twice := NewSanitizer().Clean(once.HTML); twice.HTML != once.HTML || twice.Text != once.Text {
				t.Errorf("%s: cleaning again changed it", tc[0])
			}
		}
	}
}

// Where a formatting element ends, the browser moves the blocks that are open
// in it out of it, each with all that it holds, and gives up after eight: it is
// still open then, and its end tag changes nothing.
func TestFormattingThatWouldNotEnd(t *testing.T) {
	for _, tc := range []struct{ body, want string }{
		{`<b>#x</b>y/z</b>w`, `<b>#xy/z</b>w`},
		{`<a href="/x">#x</a>y/z</a>w`, `<a href="/x">#xy/z</a>w`},
		{`<a href="/x">#x<a href="/y">y/z</a>w`, `<a href="/x">#xy/zw`}, // The end tag is that of the link left out.
	} {
		in := func(blocks int, body string) string {
			return strings.NewReplacer("#", strings.Repeat("<div>", blocks), "/z", strings.Repeat("</div>", blocks)+"z").Replace(body)
		}
		if got, want := NewSanitizer().Clean(in(7, tc.body)).HTML, in(7, tc.body); got != want {
			t.Errorf("seven blocks\ngot  %s\nwant %s", got, want)
		}
		if got, want := NewSanitizer().Clean(in(8, tc.body)).HTML, in(8, tc.want); got != want {
			t.Errorf("eight blocks\ngot  %s\nwant %s", got, want)
		}
	}
}

// What the browser moves for the end tags of a whole body has a limit too: some
// around a long one took it minutes. Past it, a formatting element goes on
// until the blocks in it have ended, and all the text stays.
func TestFormattingThatMovesTooMuch(t *testing.T) {
	const blocks = 5
	piece := func(size int, tag string) string {
		return `<b>` + strings.Repeat(`<div>`, blocks) + strings.Repeat(`<hr>`, size-blocks) + `x` + tag + strings.Repeat(`</div>`, blocks) + `</b>`
	}
	const all = maxMoved / blocks      // as many elements as one end tag may be around
	again := func(tag string) string { // three more open in every paragraph
		return `<b>` + strings.Repeat(`<div>`, blocks) + `<p><i><u><s>` + strings.Repeat(`<p>x`, all/2) + tag + strings.Repeat(`</div>`, blocks) + `</b>`
	}
	inTable := func(space, tag string) string { // one more than may be moved, but only with the wbr
		return `<table><div>` + strings.Replace(piece(all-4, tag), `<hr>`, `<p><i></p>`+space+`<hr>`, 1)
	}
	for _, tc := range []struct{ name, body, want string }{
		{"as much as may be moved", piece(all, `</b>`), piece(all, `</b>`)},
		{"one more", piece(all+1, `</b>`), piece(all+1, ``)},
		{"half of it twice", piece(all/2, `</b>`) + piece(all/2, `</b>`), piece(all/2, `</b>`) + piece(all/2, `</b>`)},
		{"and once more", piece(all/2, `</b>`) + piece(all/2, `</b>`) + piece(blocks, `</b>`), piece(all/2, `</b>`) + piece(all/2, `</b>`) + piece(blocks, ``)},
		{"what opens again counts too", again(`</b>`), again(``)},
		{"and what is written for that", inTable(` `, `</b>`), inTable(`<wbr> `, ``)},
		{"what ends around no block moves nothing", piece(all, `</b>`) + `<b><i>x</b>y</i>`, piece(all, `</b>`) + `<b><i>x</b>y</i>`},
	} {
		if got := NewSanitizer().Clean(tc.body).HTML; got != tc.want {
			t.Errorf("%s: %d bytes became %d, want %d", tc.name, len(tc.body), len(got), len(tc.want))
		}
	}
}

// A summary in another means nothing. Three hundred of them in one another
// took a browser half a minute, though each is only one more open element.
func TestSummariesInOneAnother(t *testing.T) {
	const next = `<details><summary>f</summary>g</details></details>`
	body := `<details><summary>a<table><tbody><tr><td><summary>b</summary>c</td></tr></tbody></table>d</summary>e` + next
	want := `<details><summary>a<table><tbody><tr><td>bc</td></tr></tbody></table>d</summary>e` + next
	if got := NewSanitizer().Clean(body).HTML; got != want {
		t.Errorf("got  %s\nwant %s", got, want)
	}
}

// Firefox opens no formatting element again at white space in an element right
// in a table, so that a body is to it as to the others without that white
// space. It is no deeper there either, round after round.
func TestCleanedBodiesAreNotDeepInFirefox(t *testing.T) {
	for _, round := range []string{
		`<p><b></p> <rt><rt></b>`,                   // the b ends the rt only if it is around them
		`<p><b></p><h1> <h2></h1><rt><rt></h1></b>`, // the h2 ends the h1 if no b is between, and the last </h1> then nothing
	} {
		once := NewSanitizer().Clean(`<table><div>` + strings.Repeat(round, 1000))
		if got := depth(t, strings.ReplaceAll(once.HTML, " ", "")); got > deepest {
			t.Errorf("%s: %d elements in one another, want %d at most", round, got, deepest)
		}
		if twice := NewSanitizer().Clean(once.HTML); twice.HTML != once.HTML {
			t.Errorf("%s: cleaning again changed it", round)
		}
	}
}

// A wbr, at which every browser opens formatting elements again, is written
// before the white space at which Firefox does not, and nowhere else.
func TestWhiteSpaceInTables(t *testing.T) {
	const closed = `<p><b>x</p>` // with a b that waits to open again
	for _, tc := range [][2]string{
		{`<table><div>` + closed + ` <i>y</i></b> </div>` + closed + `</table>`, `<table><div>` + closed + `<wbr> <i>y</i></b> </div>` + closed + `</table>`},
		{`<table><div>` + closed + "<pre> \n<a>\n", `<table><div>` + closed + "<pre><wbr> \n\n"},
	} {
		if got := NewSanitizer().Clean(tc[0]).HTML; got != tc[1] {
			t.Errorf("%s:\ngot  %s\nwant %s", tc[0], got, tc[1])
		}
	}
	for _, body := range []string{
		"<table>\n<thead>\n<tr>\n<th> <b>x</b> <i>y</i> </th>\n</tr>\n</thead>\n<tbody>\n<tr>\n<td>" + closed + " " + closed + " </td>\n</tr>\n</tbody>\n</table>\n",
		closed + ` <table> <caption> ` + closed + ` </caption> <tr> <td> ` + closed + ` </td> </tr> </table> `,
		`<table> <div> <b>x</b> <i>y</i> <p> z </p> </div> <tr> <td> </table>`,
		`<table><div>` + closed + `y</b> </div></table>`,
		`<table><div>` + closed + "<pre>\n<i>y</i> </pre></div></table>",
		`<table>` + closed + `</table> y`,
	} {
		if got := NewSanitizer().Clean(body).HTML; got != body {
			t.Errorf("got  %s\nwant %s", got, body)
		}
	}
}

// randomDeep is n numbers, with what may leave elements open around them:
// blocks and other elements without an end, formatting that ends around a
// block, tables in tables, and end tags of all these. And it is the numbers.
func randomDeep(r *rand.Rand, n int) (body, words string) {
	pieces := []string{
		`<div>`, `<blockquote>`, `<ul><li>`, `<dl><dt>`, `<span>`, `<p>`, `<h1>`, `<ruby><rt>`,
		`<b><div></b>`, `<i id="#"><b><blockquote></i></b>`, `<a href="/#"><div>`, `<u><ul><li><span></u>`,
		`<table><tr><td>`, `<table><td><b>`, `<table><caption>`, `<table><tbody><tr><th>`, `<table>`,
		`</div>`, `</blockquote>`, `</li>`, `</ul>`, `</span>`, `</p>`, `</td>`, `</tr>`, `</table>`, `</caption>`, `</b>`, `</a>`,
	}
	r.Shuffle(len(pieces), func(i, j int) { pieces[i], pieces[j] = pieces[j], pieces[i] })
	pieces = pieces[:2+r.IntN(8)]
	var b, w strings.Builder
	for i := range n {
		b.WriteString(strings.ReplaceAll(pieces[r.IntN(len(pieces))], "#", fmt.Sprint(i)) + fmt.Sprintf(" %d ", i))
		fmt.Fprint(&w, i, " ")
	}
	return b.String(), strings.TrimSpace(w.String())
}

func TestRandomDeepBodies(t *testing.T) {
	sanitizer, r := NewSanitizer(), rand.New(rand.NewPCG(9, 10))
	cut := 0
	for i := range 1500 {
		body, words := randomDeep(r, 1+r.IntN(700))
		once := sanitizer.Clean(body)
		if got := depth(t, once.HTML); got > deepest {
			t.Fatalf("body %d: %d elements in one another, want %d at most\nclean %q", i, got, deepest, once.HTML)
		}
		if once.Text != words {
			t.Fatalf("body %d: the text is not what it was\ngot  %q\nwant %q", i, once.Text, words)
		}
		if twice := sanitizer.Clean(once.HTML); twice.HTML != once.HTML || twice.Text != once.Text {
			t.Fatalf("body %d: cleaning again changed it\nonce  %q\ntwice %q", i, once.HTML, twice.HTML)
		}
		if strings.Count(once.HTML, "<") < strings.Count(body, "<")-10 {
			cut++
		}
	}
	if cut < 300 {
		t.Errorf("only %d bodies nest too deep: this proves little", cut)
	}
}

// depth is how many elements are in one another, at most, in the tree that a
// browser makes of a body.
func depth(t *testing.T, body string) int {
	t.Helper()
	var below func(node *html.Node) int
	below = func(node *html.Node) (most int) {
		for child := range node.ChildNodes() {
			if child.Type == html.ElementNode {
				most = max(most, 1+below(child))
			}
		}
		return most
	}
	return below(parsed(t, body))
}

// No more is open than the browser has open, so that a body which leaves out
// end tags, as HTML lets it or by mistake, may be of any length.
func TestOnlyWhatIsOpenCounts(t *testing.T) {
	for _, piece := range []string{
		strings.Repeat(`<table><tr><td>x`, 10) + strings.Repeat(`</td><td>y</td></tr></table>`, 10), // as mails are laid out
		`<p><span>x</p>`, `<p><span>x`, `<div><span>x</div>`, `<ul><li><span>x<li>y</ul>`, `<b><span>x</b>`,
		`<i id="x"><b><span><span><span><div>x</i></div>`, // the b ends too: it is more than three elements from the block
		`<ul><li>x<li>y</ul>`, `<dl><dt>x<dd>y</dl>`, `<ol><li>x<ul><li>y</ul><li>z</ol>`, `<ruby>x<rp>(<rt>y<rp>)</ruby>`, `<h1>x<h2>y`,
		`<div><ul></div><li>x</ul></li>`, `<div><blockquote><span>x</div>`, `<li>x`, `<table><tr><td><div><span>x</table>`,
		`x<br><img src="/x"><input type="checkbox"><hr>`,
	} {
		body := strings.Repeat(piece, 1000)
		if got := NewSanitizer().Clean(body).HTML; got != body {
			t.Errorf("%s, a thousand times: %d bytes became %d", piece, len(body), len(got))
		}
	}
}

// At the limit, a table opens with a row and a cell or not at all. What does
// not stay open is kept, and formatting has its own limit.
func TestTheLastThatFit(t *testing.T) {
	const table, after = `<table><tbody><tr><td>x</td></tr></tbody></table>y`, `<b>x</b><br><hr><img src="/x">y`
	for _, tc := range []struct {
		open       int
		body, want string
	}{
		{maxOpen - 4, table, table},
		{maxOpen - 3, table, `xy`},
		{maxOpen - 1, `<p>x</p>` + after, `<p>x</p>` + after},
		{maxOpen, `<p>x</p>` + after, `x` + after},
	} {
		in := strings.Repeat(`<div>`, tc.open)
		if got := NewSanitizer().Clean(in + tc.body).HTML; got != in+tc.want {
			t.Errorf("in %d blocks, %s became %s, want %s", tc.open, tc.body, strings.TrimPrefix(got, in), tc.want)
		}
	}
}

// around is what HTML's parser has open at the end of a body: the elements
// around a comment there, which itself opens none again. Of a table, only itself
// and the cell are among them.
func around(t *testing.T, body string) (open []string) {
	t.Helper()
	for node := range parsed(t, body+"<!---->").Descendants() {
		if node.Type != html.CommentNode {
			continue
		}
		for up := range node.Ancestors() {
			if up.Type == html.ElementNode && !slices.Contains(strings.Fields("html head body thead tbody tr colgroup"), up.Data) {
				open = append(open, up.Data)
			}
		}
	}
	slices.Reverse(open)
	return open
}

// What nesting has open after each tag and text is what HTML's parser has open,
// whatever the tags. So it is in Firefox, which opens none again at white space
// in an element right in a table: as if that were not there. Go's parser makes
// three mistakes that the bodies keep clear of:
//   - Where a formatting element ends around another that is more than three
//     elements from a block, that one stays open. So a body with two kinds of
//     them has no other element that is no block.
//   - A th does not end a caption.
//   - In a pre that is still empty, a line feed is dropped after any tag.
func TestNestingFollowsTheParser(t *testing.T) {
	sanitizer, r := NewSanitizer(), rand.New(rand.NewPCG(11, 12))
	groups := []string{"p pre h1 h2 hr div", "ul ol li div p", "dl dt dd div p", "ruby rt rp rtc p", "table tr td caption colgroup input", "table tbody tr th thead col"}
	mistaken := regexp.MustCompile(`<pre[^>]*>\n?(<[^>]*>)+\n`)
	all, forms, seen, compared := strings.Fields(blockTags+" "+inlineTags), slices.Sorted(maps.Keys(formatting)), map[string]bool{}, 0
	for i := range 6000 {
		names := strings.Fields(groups[r.IntN(len(groups))] + " " + groups[r.IntN(len(groups))])
		for range 4 {
			names = append(names, all[r.IntN(len(all))])
		}
		form, caption := forms[r.IntN(len(forms))], slices.Contains(names, "caption")
		second := []string{form, forms[r.IntN(len(forms))]}[r.IntN(2)]
		names = slices.DeleteFunc(names, func(name string) bool {
			return formatting[name] || caption && name == "th" || second != form && !isBlock(name) && !voidElements[name]
		})
		names = append(names, form, second)
		var body strings.Builder
		for range r.IntN(50) {
			name := names[r.IntN(len(names))]
			attribute := []string{`id="x"`, `type="hidden"`}[r.IntN(2)]
			body.WriteString([]string{"<" + name + " " + attribute + ">", "<" + name + " " + attribute + ">", "</" + name + ">", "x", " ", "\n"}[r.IntN(6)])
		}
		clean := sanitizer.Clean(body.String()).HTML
		if again := sanitizer.Clean(clean).HTML; again != clean {
			t.Fatalf("body %d: cleaning again changed it\nonce  %q\ntwice %q", i, clean, again)
		}
		if mistaken.MatchString(clean) {
			continue
		}
		c, tokenizer, read, firefox := newCleaned(), html.NewTokenizer(strings.NewReader(clean)), "", ""
		for tokenizer.Next() != html.ErrorToken {
			raw := string(tokenizer.Raw())
			token := tokenizer.Token()
			read += raw
			if strings.TrimSpace(raw) != "" || c.nesting.level().cell || c.nesting.current() == "table" {
				firefox += raw
			}
			c.read(token)
			seen[token.Data] = true
			compared++
			var got []string
			for i, open := range c.nesting.open {
				if in := c.nesting.level(); in.cell || i != in.open-1 || i == len(c.nesting.open)-1 { // What is right in a table is before it in the tree.
					got = append(got, open.name)
				}
			}
			for _, body := range []string{read, firefox} {
				if want := around(t, body); !slices.Equal(got, want) {
					t.Fatalf("body %d: open are %v\nto the parser %v\nafter %q", i, got, want, body)
				}
			}
		}
	}
	for _, name := range all {
		if !seen[name] {
			t.Errorf("no body has a %s", name)
		}
	}
	if compared < 50000 {
		t.Errorf("compared only %d times: this proves little", compared)
	}
}

// The lists that nesting and tables go by leave out no tag the policy permits:
// HTML's formatting elements, the parts of a table, and the elements that
// HTML's parser counts inside a formatting element where that ends, its
// special ones. And the policy itself removes no tag that has no attribute: it
// would take the end tag of another for that tag's.
func TestNestingKnowsThePermittedTags(t *testing.T) {
	policy := editorPolicy()
	ofHTML := strings.Fields("a b big code em font i nobr s small strike strong tt u")
	parts := strings.Fields("caption col colgroup tbody td tfoot th thead tr")
	special := strings.Fields(`address applet area article aside base basefont bgsound blockquote body br button caption center col colgroup dd details dir div dl dt
		embed fieldset figcaption figure footer form frame frameset h1 h2 h3 h4 h5 h6 head header hgroup hr html iframe img input keygen li link listing main
		marquee menu meta nav noembed noframes noscript object ol p param plaintext pre script search section select source style summary table tbody td template
		textarea tfoot th thead title tr track ul wbr xmp`)
	for _, tag := range strings.Fields(blockTags + " " + inlineTags) {
		if want := slices.Contains(ofHTML, tag); formatting[tag] != want {
			t.Errorf("%s: formatting=%v want %v", tag, formatting[tag], want)
		}
		if slices.Contains(special, tag) && !separators[tag] && !voidElements[tag] && !slices.Contains(parts, tag) {
			t.Errorf("%s: a block to HTML's parser that nesting does not follow", tag)
		}
		if _, part := places[tag]; part != slices.Contains(parts, tag) {
			t.Errorf("%s: has a place in a table=%v want %v", tag, part, !part)
		}
		if policy.Sanitize("<"+tag+">") == "" {
			t.Errorf("%s: the policy removes it when it has no attribute", tag)
		}
	}
}

// elements is how many elements and texts a browser makes of a body.
func elements(t *testing.T, body string) int {
	t.Helper()
	root, err := html.Parse(strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	n := 0
	for range root.Descendants() {
		n++
	}
	return n
}

// tags is how many tags and texts a body has.
func tags(body string) int {
	n, tokenizer := 0, html.NewTokenizer(strings.NewReader(body))
	for tokenizer.Next() != html.ErrorToken {
		n++
	}
	return n
}

// maxElements is how many elements and texts, for each of its tags and texts,
// a browser may make of a cleaned body: the formatting elements it opens
// again, that tag's own, and one that HTML implies.
const maxElements = maxFormatting + 2

// Each of these bodies leaves more formatting elements open the longer it
// is, each in a way of its own, and the paragraphs after them would hold them
// all: the browser makes many times more elements of the body than it has
// tags, but not of what cleaning leaves.
func TestCleanedBodiesDoNotMultiply(t *testing.T) {
	each := func(n int, format string) string {
		var b strings.Builder
		for i := range n {
			b.WriteString(strings.ReplaceAll(format, "#", fmt.Sprint(i)))
		}
		return b.String()
	}
	const blocks, ends = `<div><div><div><div><div><div><div><div>`, `</div></div></div></div></div></div></div></div>`
	paragraphs := strings.Repeat("<p>x", 1000)
	for _, tc := range []struct{ name, body string }{
		{"never closed", `<p>` + each(100, `<b id="#">`)},
		{"of every name", `<p>` + each(20, `<b id="#"><code id="#"><em id="#"><i id="#"><s id="#"><small id="#"><strike id="#"><strong id="#"><tt id="#"><u id="#">`)},
		{"closed inside a cell", each(100, `<div><b id="#"><table><tr><td></b></td></tr></table></div>`)},
		{"closed inside a caption", each(100, `<div><b id="#"><table><caption></b></caption></table></div>`)},
		{"closed inside blocks that a cell has the end tags of", each(100, `<div><b id="#">`+blocks+`<table><tr><td>`+ends+strings.Repeat(`<ul>`, 8)+`</table>`+strings.Repeat(`</ul>`, 8)+`</b>`+ends+`</div>`)},
		{"opened in a table and closed inside a cell of it", each(100, `<table><b id="#"><tr><td></b></td></tr></table>`)},
		{"opened in a table and closed inside a header cell", each(100, `<table><b id="#"><tr><th></b></th></tr></table>`)},
		{"opened in a table and closed inside its caption", each(100, `<table><b id="#"><caption></b></caption></table>`)},
		{"opened in what is a cell only in a table", each(100, `<div><td><b id="#"></td></div>`)},
		{"opened in what is a cell only in a table, after two of which the second ended the first", `<table><table></table>` + each(100, `<div><td><b id="#"></td></div>`)},
		{"closed inside blocks that no colgroup ends", each(100, `<table><colgroup><b id="#">`+blocks+`</colgroup></b></table>`)},
		{"closed inside blocks between items", each(100, `<div><b id="#"><ul>`+strings.Repeat(`<li><p></li><div>`, 8)+`</b></ul></div>`)},
		{"closed inside items that begin after their lists have ended", each(100, `<article><b id="#">`+strings.Repeat(`<nav>`, 6)+`<div><ul></div><li></ul></div><div><dl></div><dd></dl></div></b></article>`)},
		{"closed inside eight blocks", each(100, `<div><b id="#">`+blocks+`</b>`+ends+`</div>`)},
		{"closed inside seven blocks and a paragraph", each(100, `<div><b id="#">`+blocks[len(`<div>`):]+`<p></b></p>`+ends)},
		{"closed inside eight blocks, opened inside as many others", each(100, `<div>`+blocks+`<b id="#">`+ends+`x`+blocks+`</b>`+ends+`</div>`)},
		{"closed inside an item that stays open", each(100, `<div><b id="#"><li><ul><ul><ul><ul><ul><ul><ul></li></b></ul></ul></ul></ul></ul></ul></ul></li></div>`)},
		{"closed after four alike", each(40, `<b><b><b><b></b></b></b><div></b>`) + each(40, `</div><p><b id="#"></p></b>`)},
	} {
		body := tc.body + paragraphs
		if got, limit := elements(t, body), maxElements*tags(body); got <= limit {
			t.Errorf("%s: %d elements before cleaning, no more than the %d a cleaned body may have: this proves nothing", tc.name, got, limit)
		}
		clean := NewSanitizer().Clean(body).HTML
		if got, limit := elements(t, clean), maxElements*tags(clean); got > limit {
			t.Errorf("%s: %d elements, want at most %d", tc.name, got, limit)
		}
		if !strings.HasSuffix(clean, paragraphs) {
			t.Errorf("%s: the paragraphs that follow changed", tc.name)
		}
	}
}

// randomBody is n tags and texts, of a few names: permitted ones and others,
// opened and closed in no order, with attributes that are kept, changed and
// removed.
func randomBody(r *rand.Rand, n int) string {
	names := strings.Fields(blockTags + " " + inlineTags + " font script select template tfoot textarea title unknown")
	r.Shuffle(len(names), func(i, j int) { names[i], names[j] = names[j], names[i] })
	names = names[:1+r.IntN(12)]
	attributes := []string{
		`id="#"`, `class="a b"`, `title="a &amp; &quot;b&quot; <c>"`, `data-id="#"`, `href="/#?a=1&amp;b=2"`, `href="javascript:#"`, `href=" http://EXAMPLE.test/%7e a "`,
		`src="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"`, `src=" https://example.test/# "`, `src="javascript:#"`, `src="a:b//%zz"`, `src="#"`, `src="%2F/&quot;"`, `href="/%2F<#"`, `href="?#&nbsp;&num;"`, `href="%2F/é@@"`, `data-emoji-url="//example.test/../#"`,
		`data-text-color=" red "`, `data-text-color="url(#)"`, `background="#fff"`, `background="x("`, `textcolor="light-blue"`, `onclick="x()"`, `checked`, `checked=""`,
		`style="color: red; text-align: center"`, `style="color:RED;;x:y"`, `style="width: 10px; position: fixed"`, `style="color: \72 ed"`, `style="("`,
		`entity_name="user_mention" entity_identifier="11111111-1111-4111-8111-111111111111"`, `ID=x id=y`, `/`, `=`, `"`,
		`title="</i><img src=x onerror=x()>"`, `title='<b id="#">'`, `title=<b`, `title="<p>`, `title='</div>`,
	}
	texts := []string{"x", " ", "\n", "&amp;", "&lt;b&gt;", "&#0;", "&nbsp;", "<", "&", "<!-- c -->", "<!", "</", "é", "&notit;", "\r\n", "]]>", "<![CDATA[x]]>"}
	var body strings.Builder
	var open []string
	ends := 0.2 + 0.5*r.Float64()
	for i := range n {
		switch x := r.Float64(); {
		case x < 0.2:
			body.WriteString(texts[r.IntN(len(texts))])
		case x < 0.2+0.8*ends:
			name := names[r.IntN(len(names))]
			if len(open) > 0 && r.IntN(4) > 0 {
				at := max(0, len(open)-1-r.IntN(3))
				name = open[at]
				open = slices.Delete(open, at, at+1)
			}
			body.WriteString("</" + name + ">")
		default:
			name := names[r.IntN(len(names))]
			open = append(open, name)
			body.WriteString("<" + name)
			for range r.IntN(3) {
				body.WriteString(" " + strings.ReplaceAll(attributes[r.IntN(len(attributes))], "#", fmt.Sprint(i)))
			}
			body.WriteString([]string{">", ">", ">", "/>"}[r.IntN(4)])
		}
	}
	return body.String()
}

// Cleaning what was cleaned changes nothing, so a body sent back as it was
// answered is the body stored; no body runs a script, and none multiplies in
// the browser.
func TestRandomBodies(t *testing.T) {
	sanitizer, r := NewSanitizer(), rand.New(rand.NewPCG(1, 2))
	for i := range 10000 {
		body := randomBody(r, 1+r.IntN(60))
		once := sanitizer.Clean(body)
		twice := sanitizer.Clean(once.HTML)
		if twice.HTML != once.HTML || twice.Text != once.Text || !slices.Equal(twice.MentionIDs, once.MentionIDs) ||
			!slices.Equal(twice.ImageIDs, once.ImageIDs) || twice.HasImage != once.HasImage {
			t.Fatalf("body %d: cleaning again changed it\nbody  %q\nonce  %q %+v\ntwice %q %+v", i, body, once.HTML, once, twice.HTML, twice)
		}
		for element := range parsed(t, once.HTML).Descendants() {
			if element.Data == "script" || slices.ContainsFunc(element.Attr, func(attr html.Attribute) bool { return strings.HasPrefix(attr.Key, "on") }) {
				t.Fatalf("body %d: <%s %v> would run\nbody  %q\nclean %q", i, element.Data, element.Attr, body, once.HTML)
			}
		}
		if got, limit := elements(t, once.HTML), 10+maxElements*tags(once.HTML); got > limit {
			t.Fatalf("body %d: %d elements, want at most %d\nbody  %q\nclean %q", i, got, limit, body, once.HTML)
		}
	}
}
