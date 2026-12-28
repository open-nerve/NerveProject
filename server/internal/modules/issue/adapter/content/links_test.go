package content

import (
	"fmt"
	"math"
	"math/rand/v2"
	"strings"
	"testing"

	"golang.org/x/net/html"
)

// longLink is the start tag of a link that may be repeated five times.
func longLink(name string) string {
	tag := `<a href="https://example.test/` + name + "/"
	return tag + strings.Repeat("a", maxLinkRepeated/5-len(tag)-2) + `">`
}

// noLink is what is left of its start tag when it is repeated more often.
const noLink = `<a class="">`

// A link that people write is kept, a long address in a few blocks and a
// short one in many.
func TestLinksKept(t *testing.T) {
	address := func(n int) string {
		const site = "https://example.test/"
		return site + strings.Repeat("a", n-len(site))
	}
	link := func(n int, inside string) string { return `<a href="` + address(n) + `">` + inside + `</a>` }
	for _, tc := range []struct{ name, body string }{
		{"a long address around five paragraphs", link(3000, strings.Repeat(`<p>x</p>`, 5))},
		{"around five items", link(3000, `<ul>`+strings.Repeat(`<li><p>x</p></li>`, 5)+`</ul>`)},
		{"around five cells", link(3000, `<table><tbody>`+strings.Repeat(`<tr><td><p>x</p></td></tr>`, 5)+`</tbody></table>`)},
		{"with all that the editor gives a link", `<a target="_blank" rel="noopener noreferrer nofollow" class="text-accent-secondary underline underline-offset-[3px] hover:text-accent-primary transition-colors cursor-pointer" href="` + address(3000) + `">` + strings.Repeat(`<p>x</p>`, 5) + `</a>`},
		{"a short address around a hundred paragraphs", link(100, strings.Repeat(`<p>x</p>`, 100))},
		{"white space between blocks is not content", link(3000, strings.Repeat("\n  <p>x</p>", 20)+"\n")},
		{"an address of any length in one paragraph, whatever else is in it", `<p>` + link(2*maxLinkRepeated, strings.Repeat(`x<br><b>x</b> <i>x</i><code>x</code>`, 100)) + `</p>`},
		{"many links, each in its paragraph", strings.Repeat(`<p>`+link(3000, `x`)+`</p>`, 100)},
	} {
		if got := NewSanitizer().Clean(tc.body).HTML; got != tc.body {
			t.Errorf("%s: %d bytes became %d, want them as they were", tc.name, len(tc.body), len(got))
		}
	}
}

// The editor writes a link anew in every block it runs through, whichever
// way the blocks are made: past the limit it is no link, and only that one.
func TestLinksThroughManyBlocks(t *testing.T) {
	long := longLink("long")
	for _, tc := range []struct{ name, start, blocks, end string }{
		{"paragraphs", ``, `<p>x</p>`, ``},
		{"paragraphs without an end", ``, `<p>x`, ``},
		{"blank paragraphs", ``, `<p> </p>`, ``},
		{"blank headings", ``, `<h1> </h1>`, ``}, {"", ``, `<h2> </h2>`, ``}, {"", ``, `<h3> </h3>`, ``},
		{"", ``, `<h4> </h4>`, ``}, {"", ``, `<h5> </h5>`, ``}, {"", ``, `<h6> </h6>`, ``},
		{"items", `<ul>`, `<li>x</li>`, `</ul>`},
		{"cells", `<table><tbody><tr>`, `<td>x</td>`, `</tr></tbody></table>`},
		{"texts with rules between", ``, `x<hr>`, ``},
		{"images", ``, `<image-component src="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"></image-component>`, ``},
		{"images of others", ``, `<img src="https://example.test/a.png"/>`, ``},
		{"texts with empty blocks between", ``, `x<div></div>`, ``},
		{"non-breaking spaces with rules between", ``, "\u00a0<hr>", ``},
		{"line breaks with rules between", ``, `<br><hr>`, ``},
		{"line breaks written as end tags", `<ul>`, `<li></br>`, `</ul>`},
		{"mentions with rules between", ``, `<mention-component entity_name="user_mention"></mention-component><hr>`, ``},
	} {
		for _, blocks := range []int{5, 7} {
			body := func(start, end string) string {
				return `<p>a <a href="/b">b</a></p>` + start + tc.start + strings.Repeat(tc.blocks, blocks) + tc.end + end + `<p>c <a href="/d">d</a></p>`
			}
			want := body(long, `</a>`)
			if blocks > 5 {
				want = body(noLink, `</a>`)
			}
			want = strings.ReplaceAll(want, `</br>`, `<br>`)
			if got := NewSanitizer().Clean(body(long, `</a>`)).HTML; got != want {
				t.Errorf("%s %s, %d of them: got %d bytes, want %d", tc.name, tc.blocks, blocks, len(got), len(want))
			}
		}
	}
}

// Of the longest body that is taken, the editor repeats tens of megabytes of
// links at most, where one link alone could be gigabytes: the most is of links
// one after another, each with an address as long as what it runs through.
func TestLinksOfTheLongestBody(t *testing.T) {
	const length = 500000
	bytes := func(body string) (sum int) {
		for address, again := range repeats(t, body) {
			sum += again * len(address)
		}
		return sum
	}
	const block = `x<hr>`
	link := func(name, address, blocks int) string {
		return fmt.Sprintf(`<a href="/%d/%s">`, name, strings.Repeat("a", address)) + strings.Repeat(block, blocks) + `</a>`
	}
	one := link(0, length/2, length/2/len(block))
	if got := bytes(one); got < 10<<30 {
		t.Errorf("one link: %d bytes are repeated before cleaning, want gigabytes for this to prove anything", got)
	}
	if got := bytes(NewSanitizer().Clean(one).HTML); got != 0 {
		t.Errorf("one link: %d bytes are repeated", got)
	}
	var many strings.Builder
	address := int(math.Sqrt(maxLinkRepeated * float64(len(block))))
	for i := 0; many.Len() < length; i++ {
		many.WriteString(link(i, address, maxLinkRepeated/(address+20)))
	}
	if got := bytes(NewSanitizer().Clean(many.String()).HTML); got < 16<<20 || got > 32<<20 {
		t.Errorf("many links: %d bytes are repeated, want tens of megabytes", got)
	}
}

// Where a link ends is not always written: another begins, or nothing ends
// it. Its neighbors stay the links they were.
func TestLinksWithoutAnEnd(t *testing.T) {
	one, two := longLink("one"), longLink("two")
	paragraphs := strings.Repeat(`<p>x</p>`, 7)
	for _, tc := range []struct{ name, input string }{
		{"never ended", `<p>` + one + `x</p>` + paragraphs},
		{"ended by the next", one + paragraphs + `<a href="/a">a</a>`},
		{"the one before still ends where it began", `<a href="/a">a` + one + paragraphs + `</a>b`},
		{"two in a row", `<a href="/a">a` + one + paragraphs + two + paragraphs + `</a>b`},
		{"an end tag that a cell keeps from it", one + `<table><tbody><tr>` + strings.Repeat(`<td>x</a></td>`, 7) + `</tr></tbody></table></a>b`},
		{"an end tag that ends more with it", one + paragraphs + `<span><sub>x</a>y`},
	} {
		got, want := NewSanitizer().Clean(tc.input).HTML, strings.NewReplacer(one, noLink, two, noLink).Replace(tc.input)
		if got != want {
			t.Errorf("%s: got %d bytes, want %d", tc.name, len(got), len(want))
		}
		if again := NewSanitizer().Clean(got).HTML; again != got {
			t.Errorf("%s: cleaning again changed it", tc.name)
		}
	}
}

// In a cell of a table, another link may begin in a link. The editor writes
// the one around the table again after each of them.
func TestLinksInLinks(t *testing.T) {
	long, paragraphs := longLink("long"), strings.Repeat(`<p>x</p>`, 7)
	body := `<table><tbody><tr><td>` + strings.Repeat(`x<a href="/y">y</a>`, 7) + `</td></tr></tbody></table>`
	for address, again := range repeats(t, long+body) {
		if strings.Contains(long, address) && again < 6 {
			t.Errorf("the editor writes the link again %d times, no more than it may", again)
		}
	}
	if got := NewSanitizer().Clean(long + body).HTML; got != noLink+body {
		t.Errorf("the link stays")
	}
	// Right in the table, it would have the browser forget the one around it,
	// which then goes on in all that follows.
	for _, start := range []string{`<em>`, `<ol>`} {
		input, want := long+start+`<table><a href="/y">y</a></table><a href="/z">z</a>`+paragraphs, long+start+`<table>y</table><a href="/z">z</a>`+paragraphs
		if got := NewSanitizer().Clean(input).HTML; got != want {
			t.Errorf("%d bytes became %d, want %d", len(input), len(got), len(want))
		}
		for address, again := range repeats(t, want) {
			if strings.Contains(long, address) && again > 5 {
				t.Errorf("the editor writes the link that stays again %d times", again)
			}
		}
	}
	// One in a cell leaves the one around the table to end where it does.
	few := long + `<table><tbody><tr><td>x<a href="/y">y</a>x</td></tr></tbody></table></a>` + paragraphs
	if got := NewSanitizer().Clean(few).HTML; got != few {
		t.Errorf("%d bytes became %d, want them as they were", len(few), len(got))
	}
}

// Some tags end the block before them, and are no block themselves: what
// follows is in another.
func TestLinksThroughBlocksThatOthersEnd(t *testing.T) {
	long := longLink("long")
	for _, body := range []string{
		strings.Repeat(`<ruby><p>x<rt>y`, 4), strings.Repeat(`<ruby><p>x<rp>y`, 4), strings.Repeat(`<ruby><p>x<rtc>y`, 4),
		`<table>` + strings.Repeat(`<div>x<col>y`, 4), `<table>` + strings.Repeat(`<div>x<colgroup>y`, 4),
	} {
		for address, again := range repeats(t, long+body) {
			if again != 7 {
				t.Errorf("%s: the editor writes %.30s again %d times, want 7, more than it may", body, address, again)
			}
		}
		if got := NewSanitizer().Clean(long + body).HTML; got != noLink+body {
			t.Errorf("%s: the link stays", body)
		}
	}
}

// Its other attributes stay, however long: the editor does not write them
// where there is no address.
func TestLinksKeepTheirOtherAttributes(t *testing.T) {
	rest := ` target="_blank" title="` + strings.Repeat("t", maxLinkRepeated) + `">` + strings.Repeat(`<p>x</p>`, 7) + `</a>`
	if got := NewSanitizer().Clean(`<a href="/a"` + rest).HTML; got != `<a`+rest {
		t.Errorf("got %d bytes, want %d", len(got), len(`<a`+rest))
	}
	if got := NewSanitizer().Clean(`<a` + rest).HTML; got != `<a`+rest {
		t.Errorf("without an address, %d bytes became %d", len(`<a`+rest), len(got))
	}
}

// repeats is how many times the editor writes each link of a body again, by
// its address. It writes a link around each image in it, and around each run
// of content that no block and no other link breaks: a text, a line break or a
// mention, but not white space alone unless a line has just begun.
func repeats(t *testing.T, body string) map[string]int {
	t.Helper()
	root, err := html.Parse(strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	again, last, line := map[string]int{}, "", false
	write := func(link string) {
		if _, before := again[link]; before {
			again[link]++
		} else {
			again[link] = 0
		}
		last = link
	}
	var read func(node *html.Node, link string)
	read = func(node *html.Node, link string) {
		content, block := false, false
		switch {
		case node.Type == html.TextNode:
			content = line || strings.Trim(node.Data, " \t\r\n\f") != ""
		case node.Type != html.ElementNode:
		case node.Data == "a":
			if address := attribute(html.Token{Attr: node.Attr}, "href"); address != "" {
				link = address
			}
		case node.Data == "br" || node.Data == "mention-component":
			content = true
		case node.Data == "img" || node.Data == "image-component":
			write(link)
			last, line = "", false
			return // An image has no content to the editor.
		case separators[node.Data]:
			block = true
		}
		if content && link != last {
			write(link)
		}
		if block {
			last, line = "", lines[node.Data]
		}
		for child := range node.ChildNodes() {
			read(child, link)
		}
		if block {
			last, line = "", false
		}
	}
	read(root, "")
	delete(again, "")
	return again
}

// randomLinks is n pieces of a body, among them links with addresses of their
// own, that begin and end anywhere.
func randomLinks(r *rand.Rand, n int) string {
	pieces := strings.Fields(`<p> </p> <p> </p> <div> </div> <h1> </h1> <ul> <li> </li> </ul> <blockquote> </blockquote> <table> <tr> <td> </td> </tr> </table> <caption> <b> </b> <i> </i> <span> </span> <ruby> <rt> </ruby> <col> <br> </br> <hr> <img/src="/i"> x x x x &nbsp; </a>`)
	r.Shuffle(len(pieces), func(i, j int) { pieces[i], pieces[j] = pieces[j], pieces[i] })
	pieces = append(pieces[:4+r.IntN(len(pieces)-4)], " ", "\n", "x", "x", `<mention-component entity_name="user_mention"></mention-component>`)
	var body strings.Builder
	for i := range n {
		if r.IntN(10) == 0 {
			fmt.Fprintf(&body, `<a href="/%d/">`, i)
		} else {
			body.WriteString(pieces[r.IntN(len(pieces))])
		}
	}
	return body.String()
}

// Whatever a body is made of, a link that the editor would repeat past the
// limit loses its address: of each body, the one repeated most, its address
// just as long as it takes. And cleaning again finds nothing more to take out.
func TestRandomLinks(t *testing.T) {
	sanitizer, r := NewSanitizer(), rand.New(rand.NewPCG(3, 4))
	tested := 0
	for i := range 2000 {
		body := randomLinks(r, 5+r.IntN(60))
		address, most := "", 0
		for link, again := range repeats(t, sanitizer.Clean(body).HTML) {
			if again > most || again == most && link < address {
				address, most = link, again
			}
		}
		if most == 0 {
			continue
		}
		tested++
		long := address + strings.Repeat("a", maxLinkRepeated/most)
		clean := sanitizer.Clean(strings.Replace(body, address, long, 1)).HTML
		if strings.Contains(clean, long) {
			t.Fatalf("body %d: %s is repeated %d times and stays\nbody  %q\nclean %q", i, address, most, body, strings.Replace(clean, long, address, 1))
		}
		if again := sanitizer.Clean(clean).HTML; again != clean {
			t.Fatalf("body %d: cleaning again changed it\nbody  %q\nonce  %q\ntwice %q", i, body, clean, again)
		}
	}
	if tested < 1000 {
		t.Errorf("a link was repeated in %d bodies only: this proves little", tested)
	}
}

// The editor writes a text's colors again in every block too: a value longer
// than any color is none.
func TestLongColors(t *testing.T) {
	for _, tc := range []struct {
		value string
		kept  bool
	}{
		{"lightgoldenrodyellow", true},
		{"rgba(171.123456789, 205.123456789, 239.123456789, 0.123456)", true},
		{strings.Repeat("a", maxColor), true},
		{strings.Repeat("a", maxColor+1), false},
		{"rgb(" + strings.Repeat("1", maxColor) + ")", false},
	} {
		for _, format := range []string{`<span data-text-color="%s">x</span>`, `<span data-background-color="%s">x</span>`, `<table><tbody><tr><td background="%s">x</td></tr></tbody></table>`} {
			body := fmt.Sprintf(format, tc.value)
			if got := NewSanitizer().Clean(body).HTML; (got == body) != tc.kept {
				t.Errorf("%d characters, %s: got %s", len(tc.value), format, got)
			}
		}
	}
}
