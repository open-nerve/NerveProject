/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, it } from "vitest";
import { bare, createEditor, destroyEditors, pasteText, selectBars } from "../editor-test-fixture";

// A list is pasted as one list, whatever block an item of it begins with: the item gets the empty paragraph that it lacks,
// as it does in a document that is opened.

afterEach(() => destroyEditors());

const paste = async (text: string, into = "<p>|</p>", type = "text/html") => {
  const editor = await createEditor({ content: into });
  selectBars(editor);
  pasteText(editor, text, type);
  editor.state.doc.check();
  return bare(editor.getHTML()).replace(
    / (?:colspan|rowspan|colwidth|style|data-emoji-unicode|data-logo-in-use)="[^"]*"/g,
    ""
  );
};

const CELLS = "<table><tbody><tr><td><p>c</p></td></tr></tbody></table>";
const BLOCKS = [
  { block: "<pre><code>x</code></pre>", markdown: "```\n  x\n  ```" },
  { block: "<blockquote><p>q</p></blockquote>", markdown: "> q" },
  { block: "<h2>h</h2>", markdown: "## h" },
  { block: "<ul><li><p>n</p></li></ul>", markdown: "- n" },
  { block: CELLS, markdown: undefined },
  { block: '<div data-block-type="callout-component"><p>n</p></div>', markdown: undefined },
];
const A = "<li><p>a</p></li>";
const B = "<li><p>b</p></li>";
const PLACES = [
  { place: "first", list: (item: string) => `<ol>${item}${A}${B}</ol>`, lines: (item: string) => [item, "a", "b"] },
  {
    place: "between two",
    list: (item: string) => `<ol>${A}${item}${B}</ol>`,
    lines: (item: string) => ["a", item, "b"],
  },
  { place: "last", list: (item: string) => `<ol>${A}${B}${item}</ol>`, lines: (item: string) => ["a", "b", item] },
];

describe.each(BLOCKS)("an item that begins with $block", ({ block, markdown }) => {
  const whole = `<li><p></p>${block}</li>`;
  it.each(PLACES)("is pasted in its list as the $place", async ({ list, lines }) => {
    expect(await paste(list(`<li>${block}</li>`))).toBe(list(whole));
    expect(await paste(list(`<li>\n  <div>${block}</div>\n</li>`)), "laid out").toBe(list(whole));
    if (markdown) {
      const text = lines(markdown).map((line) => `- ${line}`);
      expect(await paste(text.join("\n"), "<p>|</p>", "text/plain")).toBe(list(whole).replaceAll(/(<\/?)ol/g, "$1ul"));
    }
  });
});

it("keeps the list in the cells of a table that are pasted without it", async () => {
  const cell = "<td><ol><li>a</li><li><pre><code>x</code></pre></li></ol></td>";
  expect(await paste(`<tr>${cell}<td>c</td></tr>`)).toContain(
    "<li><p>a</p></li><li><p></p><pre><code>x</code></pre></li></ol></td><td><p>c</p></td>"
  );
});

// Copied from behind the paragraph of an item, as ProseMirror marks it: what is pasted begins with the code.
it("adds nothing to an item that was cut open", async () => {
  const copied = `<ol data-pm-slice="3 4 []"><li><pre><code>x</code></pre></li>${B}</ol>`;
  expect(await paste(copied, "<ul><li><p>o|</p></li></ul>")).toBe("<ul><li><p>ox</p></li><li><p>b</p></li></ul>");
});
