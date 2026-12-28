/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { EditorContent } from "@tiptap/react";
import { Editor, getHTMLFromFragment } from "@tiptap/core";
import { Fragment } from "@tiptap/pm/model";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Selection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEditor } from "@/hooks/use-editor";
import type { EditorRefApi } from "@/types";
import { CustomStarterKitExtension } from "@/extensions/starter-kit";
import { getDocumentHTML, StoredHTMLExtension } from "@/extensions/stored-html";
import { bare, createEditor, destroyEditors, getEditorMetaData, pasteText } from "./editor-test-fixture";

// What the server stores is HTML, written by this editor or by an API client. Opening it must show that HTML and
// nothing else: it is never read as Markdown.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mentionHandler = { getMentionedEntityDetails: () => undefined, renderComponent: () => null };
const noExtensionsDisabled: never[] = [];
const onChange = vi.fn<(json: object, html: string) => void>();

let root: Root | undefined;
let editor: Editor | null = null;
const ref: { current: EditorRefApi | null } = { current: null };

type Props = { editable: boolean; initialValue: string };

function Host({ editable, initialValue }: Props) {
  editor = useEditor({
    disabledExtensions: noExtensionsDisabled,
    editable,
    enableHistory: true,
    forwardedRef: ref,
    label: "Text",
    getEditorMetaData,
    initialValue,
    mentionHandler,
    onChange,
  });
  return <EditorContent editor={editor} />;
}

/** Lets the editor do what it leaves for a later task, such as its "create" event and what follows a focus. */
const settle = () =>
  act(async () => {
    if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(5_000);
    else await new Promise((resolve) => setTimeout(resolve, 0));
  });

const render = async (props: Props) => {
  root ??= createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root!.render(<Host {...props} />));
  await settle();
};

afterEach(async () => {
  vi.useRealTimers();
  await act(async () => root?.unmount());
  root = undefined;
  editor = null;
  onChange.mockReset();
  destroyEditors();
  document.body.replaceChildren();
});

// Every way the web app hands stored HTML to the editor.
const entries: Record<string, (editable: boolean, html: string) => Promise<void>> = {
  "the initial content": (editable, html) => render({ editable, initialValue: html }),
  setEditorValue: async (editable, html) => {
    await render({ editable, initialValue: "<p></p>" });
    await act(async () => ref.current!.setEditorValue(html));
  },
};

const BLANK_LINE_IN_CODE =
  "<p>before</p><pre><code>const a = 1;\n\nconst b = 2;</code></pre><p>after *y* and __z__</p>";

// Everything in these has to survive as it was stored.
const STORED = [
  { name: "a blank line in a code block between paragraphs", html: BLANK_LINE_IN_CODE },
  {
    name: "a document that starts with such a code block",
    html: "<pre><code>const a = 1;\n\nconst b = 2;</code></pre><p>after *y*</p>",
  },
  {
    name: "two code blocks of several lines",
    html: "<pre><code>a\nb</code></pre><p>mid</p><pre><code>c\nd *x*\ne</code></pre><p>tail *y*</p>",
  },
  {
    name: "indented code after a blank line",
    html: "<h2>Steps</h2><pre><code>if (x) {\n\n    run();\n}</code></pre>",
  },
  {
    name: "a code block without a blank line",
    html: "<p>before</p><pre><code>a\nb *x*</code></pre><p>after *y*</p>",
  },
  {
    name: "code that reads as Markdown, ending in a new line",
    html: "<p>config</p><pre><code># title\n\n- item\n\n```\n&lt;T&gt;\n</code></pre>",
  },
  {
    name: "the consecutive spaces of a text",
    html: "<p>  a   b  </p><p><strong>x </strong> y</p><ul><li><p> c  d</p></li></ul>",
  },
  { name: "code in a link", html: '<p>see <a href="https://x.test/a"><code>foo()</code></a> now</p>' },
  ...["strong", "em", "s", "u"].map((mark) => ({
    name: `code in <${mark}>`,
    html: `<p>use <${mark}><code>old_api()</code></${mark}> now</p>`,
  })),
  { name: "a link that is code in part", html: '<p><a href="https://x.test/a">the <code>foo()</code> page</a></p>' },
  { name: "bold text that is code in part", html: "<p><strong>run <code>make</code> first</strong></p>" },
  {
    name: "code in a link and in marks within it",
    html: '<p><a href="https://x.test/a"><strong><s><code>foo()</code></s></strong></a> <em><u><code>x</code></u></em></p>',
  },
  {
    name: "emojis as the characters they are, also in a link, in bold text and in code",
    html:
      '<p>⚠️ 1️⃣ 🐕 🖥️ 👍🏽 👨‍👩‍👧 Acme™ <a href="https://x.test/a">🚀</a> <strong>a 🚀 b</strong> <code>echo 🚀</code></p>' +
      "<pre><code>x = '🚀'</code></pre>",
  },
];

const LINKED = (image: string) => `<a href="https://x.test/a">${image}</a>`;
const PICTURE =
  '<image-component src="asset-1" width="35%" height="auto" alignment="left" status="uploaded"></image-component>';

// Everything in these has to survive as it was stored, too. The link of an image is not one of a text.
const LINKED_IMAGES = [
  { name: "an image in a link", html: LINKED(PICTURE) },
  {
    name: "the image of another page in a link",
    html: LINKED('<img src="https://x.test/i.png" alt="i" width="35%" alignment="left">'),
  },
  { name: "two images in links beside one that is in none", html: `${LINKED(PICTURE)}${PICTURE}${LINKED(PICTURE)}` },
  {
    name: "an image in a link between the parts of its text",
    html: `<p>${LINKED("a")}</p>${LINKED(PICTURE)}<p>${LINKED("b")}</p>`,
  },
  { name: "an image in a link in a quote", html: `<blockquote><p>a</p>${LINKED(PICTURE)}</blockquote>` },
];

const HIGHLIGHTED_CODE = {
  html: '<p>before</p><pre><code><span class="hljs-a">a</span>\n<span>b</span>\n  <span>c</span></code></pre>',
  opened: "<p>before</p><pre><code>a\nb\n  c</code></pre>",
};

const MENTION = '<mention-component entity_identifier="user-ada" entity_name="user_mention"></mention-component>';

// The line breaks of an API client's HTML, and the spaces around them, mean what they mean to a browser: nothing at the
// edge of a line, one space inside it, and themselves in <pre>.
const LAID_OUT = [
  { name: "the lines of highlighted code", ...HIGHLIGHTED_CODE },
  {
    name: "a line break between two marks",
    html: "<p><strong>Status:</strong>\n<em>done</em></p>",
    opened: "<p><strong>Status:</strong> <em>done</em></p>",
  },
  {
    name: "a line break next to a space of its own",
    html: "<p><strong>Status: </strong>\n<em>done</em></p>",
    opened: "<p><strong>Status: </strong><em>done</em></p>",
  },
  { name: "a line break after <br>", html: "<p>a<br>\nb<br />\n  c</p>", opened: "<p>a<br>b<br>c</p>" },
  { name: "an indented paragraph", html: "<p>\n  one\n  two\n</p>", opened: "<p>one two</p>" },
  {
    name: "line breaks around a mention",
    html: `<p>\n  ${MENTION}\n  and\n  ${MENTION}\n</p>`,
    opened: `<p>${MENTION} and ${MENTION}</p>`,
  },
  {
    name: "an indented list and the texts of its items",
    html: "<p>a</p>\n\n<ul>\n    <li>\n        one\n        <ul>\n            <li>two</li>\n        </ul>\n    </li>\n\n    <li>three</li>\n</ul>\n",
    opened: "<p>a</p><ul><li><p>one</p><ul><li><p>two</p></li></ul></li><li><p>three</p></li></ul>",
  },
  { name: "text beside a block", html: "<div>a\n<div>b</div>\nc</div>", opened: "<p>a</p><p>b</p><p>c</p>" },
  {
    name: "inline code over two lines",
    html: "<p>run <code>make\n  lint</code>\nfirst</p>",
    opened: "<p>run <code>make lint</code> first</p>",
  },
  {
    name: "the spaces that a text without a block starts with",
    html: "  a <strong>b</strong>",
    opened: "<p>  a <strong>b</strong></p>",
  },
  {
    name: "a whole page",
    html: "<html>\n<head><title>t</title></head>\n<body class='page'>\n<p>a</p>\n<p>b</p>\n</body>\n</html>",
    opened: "<p>a</p><p>b</p>",
  },
  {
    name: "Windows line breaks",
    html: "<p>a</p>\r\n\r\n<p>b\r\nc</p>\r\n<pre><code>x\r\n\r\n  y</code></pre>\r\n",
    opened: "<p>a</p><p>b c</p><pre><code>x\n\n  y</code></pre>",
  },
];

// The server ends a word at each of these, as a browser does, and the editor has no node for them.
const BLOCKS_WITHOUT_A_NODE = [
  { html: "<details><summary>s</summary>body</details>", opened: "<p>s</p><p>body</p>" },
  {
    html: "<p>x</p><details>\n<summary>Log</summary>\nfailed\n</details>y",
    opened: "<p>x</p><p>Log</p><p>failed</p><p>y</p>",
  },
  { html: "<details><summary><h3>t</h3></summary><p>body</p></details>", opened: "<h3>t</h3><p>body</p>" },
  { html: "<dl><dt>a</dt><dt>b</dt><dd>c</dd></dl>", opened: "<p>a</p><p>b</p><p>c</p>" },
  { html: "a<center>b <em>c</em></center>d", opened: "<p>a</p><p>b <em>c</em></p><p>d</p>" },
  { html: "<nav><strong>a</strong></nav>b", opened: "<p><strong>a</strong></p><p>b</p>" },
  {
    html: "<table><caption>Cap</caption><tbody><tr><td><p>x</p></td></tr></tbody></table>",
    opened: "<table><tbody><tr><td><p>Cap</p></td></tr><tr><td><p>x</p></td></tr></tbody></table>",
  },
];

// A checkbox outside a task has no node here: it is a character of its text.
const CHECKBOXES = [
  { html: '<p>a<input type="checkbox"> b</p>', opened: "<p>a☐ b</p>" },
  { html: `<p>${MENTION}<input type="checkbox" checked> b</p>`, opened: `<p>${MENTION}☑ b</p>` },
  { html: '<p><input type="checkbox"> b <input type="checkbox"> c</p>', opened: "<p>☐ b ☐ c</p>" },
  { html: '<p>\n  <input type="checkbox">\n  b</p>', opened: "<p>☐ b</p>" },
  { html: '<p>a<br><input type="checkbox"> b</p>', opened: "<p>a<br>☐ b</p>" },
  { html: '<p><input type="checkbox">\u00a0b</p>', opened: "<p>☐&nbsp;b</p>" },
  { html: '<pre><code><input type="checkbox"> b</code></pre>', opened: "<pre><code>☐ b</code></pre>" },
  { html: '<p>a <input type="radio"> b</p>', opened: "<p>a  b</p>" },
];

// An item starts with a paragraph here. One that starts with another block gets an empty one, and the list goes on.
const ITEMS_WITHOUT_TEXT = [
  {
    html: '<ol start="3"><li>a</li><li><pre><code>x</code></pre>t</li><li>b</li></ol>',
    opened: '<ol start="3"><li><p>a</p></li><li><p></p><pre><code>x</code></pre><p>t</p></li><li><p>b</p></li></ol>',
  },
  {
    html: "<ul><li>\n  <div><blockquote>q</blockquote></div>\n</li><li>b</li></ul>",
    opened: "<ul><li><p></p><blockquote><p>q</p></blockquote></li><li><p>b</p></li></ul>",
  },
  // the paragraph that others put an image in is none
  {
    html: '<ul><li><p><img src="a"></p></li><li>b</li></ul>',
    opened: '<ul><li><p></p><img src="a" width="35%" alignment="left"></li><li><p>b</p></li></ul>',
  },
  // these have their text, or their paragraph, already
  {
    html: "<ul><li>a<pre><code>x</code></pre></li></ul>",
    opened: "<ul><li><p>a</p><pre><code>x</code></pre></li></ul>",
  },
  {
    html: `<ul><li>${MENTION}<pre><code>x</code></pre></li></ul>`,
    opened: `<ul><li><p>${MENTION}</p><pre><code>x</code></pre></li></ul>`,
  },
  {
    html: "<ul><li><p></p><pre><code>x</code></pre></li><li></li></ul>",
    opened: "<ul><li><p></p><pre><code>x</code></pre></li><li><p></p></li></ul>",
  },
];

type Outline = (string | Outline)[];
/** The texts of a document, each list as an array of its own, its items marked as in Markdown. */
const outline = (parent: ProseMirrorNode): Outline =>
  parent.children.flatMap((node, index): Outline => {
    if (node.type.name.endsWith("List")) return [outline(node)];
    if (!node.type.name.endsWith("Item")) return [node.textContent];
    const [text, ...rest] = outline(node);
    const number = (parent.attrs.start as number) + index;
    const plain = parent.type.name === "orderedList" ? `${number}.` : "-";
    const mark = node.type.name === "taskItem" ? (node.attrs.checked ? "[x]" : "[ ]") : plain;
    return [`${mark} ${text as string}`, ...rest];
  });

const DONE = '<input type="checkbox" checked="">';
const OPEN = '<input type="checkbox">';
// pymdownx, and in its own way pandoc, put the checkbox in a label
const labelled = (checkbox: string) =>
  `<label class="task-list-control">${checkbox}<span class="task-list-indicator"></span></label>`;

// A list item that starts with a checkbox is a task, whichever library rendered it and without a word of it in a class.
const TASKS: { name: string; html: string; opened: Outline }[] = [
  {
    name: "a compact list",
    html: `<ul>\n<li>${DONE} done</li>\n<li>${OPEN} open</li>\n</ul>`,
    opened: [["[x] done", "[ ] open"]],
  },
  {
    name: "a loose list",
    html: `<ul>\n<li>\n<p>${DONE} done</p>\n</li>\n<li>\n<p>${OPEN} open</p>\n<p>more</p>\n</li>\n</ul>`,
    opened: [["[x] done", "[ ] open", "more"]],
  },
  {
    name: "a loose list with the checkbox before its paragraph",
    html: `<ul>\n<li>${DONE} <p>done</p>\n</li>\n<li>${OPEN} <p>open</p>\n</li>\n</ul>`,
    opened: [["[x] done", "[ ] open"]],
  },
  {
    name: "tasks within tasks",
    html: `<ul>\n<li>${DONE} outer\n<ul>\n<li>${OPEN} inner</li>\n</ul>\n</li>\n<li>${OPEN} last</li>\n</ul>`,
    opened: [["[x] outer", ["[ ] inner"], "[ ] last"]],
  },
  {
    name: "tasks within plain items",
    html: `<ul>\n<li>outer\n<ul>\n<li>${DONE} inner</li>\n<li>${OPEN} other</li>\n</ul>\n</li>\n<li><p>last</p><ul><li>${DONE} in it</li></ul></li>\n</ul>`,
    opened: [["- outer", ["[x] inner", "[ ] other"], "- last", ["[x] in it"]]],
  },
  {
    name: "plain items within a task",
    html: `<ul><li>${DONE} outer<ul><li>inner</li></ul></li></ul>`,
    opened: [["[x] outer", ["- inner"]]],
  },
  {
    name: "a plain item before the tasks",
    html: `<ul>\n<li>a</li>\n<li>${DONE} b</li>\n<li>${OPEN} c</li>\n</ul>`,
    opened: [["- a"], ["[x] b", "[ ] c"]],
  },
  {
    name: "a plain item among the tasks",
    html: `<ul>\n<li>${DONE} a</li>\n<li>b</li>\n<li>${OPEN} c</li>\n</ul>`,
    opened: [["[x] a"], ["- b"], ["[ ] c"]],
  },
  {
    name: "plain items after the tasks",
    html: `<ul>\n<li>${DONE} a</li>\n<li>${OPEN} b</li>\n<li>c</li>\n<li>d</li>\n</ul>\n<p>after</p>`,
    opened: [["[x] a", "[ ] b"], ["- c", "- d"], "after"],
  },
  {
    name: "a plain item among the tasks of a plain item",
    html: `<ul><li>outer<ul><li>${DONE} a</li><li>b</li><li>${OPEN} c</li></ul><p>more</p></li><li>last</li></ul>`,
    opened: [["- outer", ["[x] a"], ["- b"], ["[ ] c"], "more", "- last"]],
  },
  {
    name: "a numbered list",
    html: `<ol>\n<li>${DONE} a</li>\n<li>${OPEN} b</li>\n</ol>`,
    opened: [["[x] a", "[ ] b"]],
  },
  {
    name: "a numbered list with plain items, which keep their numbers",
    html: `<ol start="4">\n<li>a</li>\n<li>${DONE} b</li>\n<li>c</li>\n<li>d</li>\n<li>${OPEN} e</li>\n<li>f</li>\n</ol>`,
    opened: [["4. a"], ["[x] b"], ["6. c", "7. d"], ["[ ] e"], ["9. f"]],
  },
  {
    name: "pymdownx's list",
    html: `<ul class="task-list">\n<li class="task-list-item">${labelled(DONE)} done</li>\n<li class="task-list-item">${labelled(OPEN)} <strong>open</strong></li>\n</ul>`,
    opened: [["[x] done", "[ ] open"]],
  },
  {
    name: "pymdownx's loose list",
    html: `<ul class="task-list">\n<li class="task-list-item">\n<p>${labelled(DONE)} done</p>\n</li>\n</ul>`,
    opened: [["[x] done"]],
  },
  {
    name: "a list with its texts in the labels",
    html: `<ul class="task-list">\n<li><label>${DONE}done</label></li>\n<li><label>${OPEN} open</label></li>\n</ul>`,
    opened: [["[x] done", "[ ] open"]],
  },
  {
    name: "GitHub's list",
    html: `<ul class="contains-task-list">\n<li class="task-list-item">${DONE} done</li>\n<li class="task-list-item">${OPEN} open</li>\n</ul>`,
    opened: [["[x] done", "[ ] open"]],
  },
  {
    name: "GitHub's list with a plain item",
    html: `<ul class="contains-task-list">\n<li class="task-list-item">${DONE} done</li>\n<li>plain</li>\n<li class="task-list-item">${OPEN} open</li>\n</ul>`,
    opened: [["[x] done"], ["- plain"], ["[ ] open"]],
  },
  {
    name: "the editor's own list with a plain item that an API client put first",
    html: `<ul data-type="taskList"><li>plain</li><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div><p>done</p></div></li></ul>`,
    opened: [["- plain"], ["[x] done"]],
  },
  {
    name: "a task without a text",
    html: `<ul><li>${DONE}</li><li>${OPEN} b</li></ul>`,
    opened: [["[x] ", "[ ] b"]],
  },
  { name: "a list without a checkbox", html: "<ul><li>a</li><li><p>b</p></li></ul>", opened: [["- a", "- b"]] },
  { name: "a numbered list without one", html: '<ol start="3"><li>a</li><li>b</li></ol>', opened: [["3. a", "4. b"]] },
];

const cellStyle = / (?:colspan|rowspan|colwidth|background|style)="[^"]*"/g;

// What is compared with what was opened is each block with the one in its place: one more behind them has none.
it.each([
  { into: "doc", content: "<p>a</p>" },
  { into: "bulletList", content: "<ul><li><p>a</p></li></ul>" },
  { into: "orderedList", content: "<ol><li><p>a</p></li></ol>" },
  { into: "taskList", content: `<ul><li>${DONE}a</li></ul>` },
  { into: "listItem", content: "<ul><li><p>a</p></li></ul>" },
  { into: "blockquote", content: "<blockquote><p>a</p></blockquote>" },
  { into: "calloutComponent", content: '<div data-block-type="callout-component"><p>a</p></div>' },
  { into: "tableCell", content: "<table><tbody><tr><td><p>a</p></td></tr></tbody></table>" },
  { into: "table", content: "<table><tbody><tr><td><p>a</p></td></tr></tbody></table>" },
])("one more at the end of a $into is a change", async ({ into, content }) => {
  const opened = await createEditor({ content });
  const { doc, tr } = opened.state;
  let parent = doc;
  let end = doc.content.size;
  doc.descendants((node, pos) => {
    if (node.type.name === into) [parent, end] = [node, pos + node.nodeSize - 1];
  });
  expect([parent.type.name, getDocumentHTML(opened)]).toEqual([into, content]);
  opened.view.dispatch(tr.insert(end, parent.lastChild!.copy(parent.lastChild!.content)));
  expect(opened.state.doc.eq(doc)).toBe(false);
  expect(getDocumentHTML(opened)).toBe(opened.getHTML());
});

describe.each(Object.keys(entries))("stored HTML opened through %s", (entry) => {
  describe.each([true, false])("editable: %s", (editable) => {
    it.each([...STORED, ...LINKED_IMAGES])("keeps $name", async ({ html }) => {
      await entries[entry](editable, html);
      expect(bare(editor!.getHTML())).toBe(html);
    });

    it.each(LAID_OUT)("reads $name as a browser would", async ({ html, opened }) => {
      await entries[entry](editable, html);
      expect(bare(editor!.getHTML())).toBe(opened);
    });

    it.each(BLOCKS_WITHOUT_A_NODE)("keeps the texts of $html apart", async ({ html, opened }) => {
      await entries[entry](editable, html);
      expect(bare(editor!.getHTML()).replace(cellStyle, "")).toBe(opened);
    });

    it.each(CHECKBOXES)("keeps the words around the checkbox of $html as they are", async ({ html, opened }) => {
      await entries[entry](editable, html);
      expect(bare(editor!.getHTML())).toBe(opened);
    });

    it("keeps an attribute that reads as a number or a boolean to the letter", async () => {
      await entries[entry](
        editable,
        '<p><a href="007">part</a> <mention-component entity_identifier="010" entity_name="user_mention"></mention-component></p>' +
          '<img src="007" alt="1.50" title="+5"><image-component src="0010" alt="true" title="00"></image-component>'
      );
      const { body } = new DOMParser().parseFromString(editor!.getHTML(), "text/html");
      const read = (selector: string, ...names: string[]) =>
        names.map((name) => body.querySelector(selector)!.getAttribute(name));
      expect(read("a", "href")).toEqual(["007"]);
      expect(read("mention-component", "entity_identifier")).toEqual(["010"]);
      expect(read("img", "src", "alt", "title")).toEqual(["007", "1.50", "+5"]);
      expect(read("image-component", "src", "alt", "title")).toEqual(["0010", "true", "00"]);
    });

    it("gives back exactly what the editor wrote, but for the block ids that it once put there", async () => {
      const html =
        '<h2 class="editor-heading-block" data-id="h">Build *once*</h2>' +
        '<pre class="" data-id="c"><code class="language-go">x := 1\n\n\tfmt.Println(x)\n\n// __init__</code></pre>' +
        '<p class="editor-paragraph-block" data-id="p">1. not a list</p>' +
        '<ul class="not-prose pl-2 space-y-2" data-id="t" data-type="taskList">' +
        '<li class="relative" data-id="i" data-checked="true" data-type="taskItem">' +
        '<label><input type="checkbox" checked="checked"><span></span></label>' +
        '<div><p class="editor-paragraph-block" data-id="x"> one, after a space</p></div></li></ul>';
      await entries[entry](editable, html);
      expect(editor!.getHTML()).toBe(html.replace(/ data-id="[^"]*"/g, ""));
    });

    it("reads the line breaks between an API client's blocks as layout, not as text or paragraphs", async () => {
      await entries[entry](
        editable,
        "<p>a</p>\n\n<p>*literal* and __literal__</p>\n<ul>\n    <li>\n        <p>one</p>\n    </li>\n\n    <li>two</li>\n</ul>\n"
      );
      expect(bare(editor!.getHTML())).toBe(
        "<p>a</p><p>*literal* and __literal__</p><ul><li><p>one</p></li><li><p>two</p></li></ul>"
      );
    });

    it("opens an API client's image paragraph as the image, with no empty paragraph above it", async () => {
      await entries[entry](
        editable,
        '<p>a</p>\n<p><img src="https://example.com/x.png"></p>\n<p>\n  <image-component src="asset-1"></image-component> b</p>' +
          `<p>\n${LINKED('\n<img src="https://example.com/y.png">\n')}</p>`
      );
      expect(editor!.state.doc.content.content.map((node) => [node.type.name, node.textContent])).toEqual([
        ["paragraph", "a"],
        ["image", ""],
        ["imageComponent", ""],
        ["paragraph", " b"],
        ["image", ""],
      ]);
    });

    it.each(ITEMS_WITHOUT_TEXT)("keeps the items of $html in one list", async ({ html, opened }) => {
      await entries[entry](editable, html);
      expect(bare(editor!.getHTML())).toBe(opened);
    });

    it("keeps any block that an item starts with in that item, of a plain list and of tasks", async () => {
      await entries[entry](editable, "");
      const { nodes } = editor!.schema;
      const blocks = Object.values(nodes).filter((type) => type.isInGroup("block") && type !== nodes.paragraph);
      expect(blocks.length).toBeGreaterThan(9);
      for (const type of blocks) {
        // neither a table without a cell nor an image without a source is read as one
        const cells = type === nodes.table ? nodes.tableRow!.create(null, nodes.tableCell!.createAndFill()) : null;
        const html = getHTMLFromFragment(Fragment.from(type.createAndFill({ src: "a" }, cells)), editor!.schema);
        for (const checkbox of ["", DONE]) {
          // oxlint-disable-next-line no-await-in-loop -- one after the other
          await act(async () =>
            ref.current!.setEditorValue(`<ol><li>${checkbox}${html}</li><li>${checkbox}b</li></ol>`)
          );
          const list = editor!.state.doc.firstChild!;
          expect([editor!.state.doc.childCount, list.childCount], type.name).toEqual([1, 2]);
          expect(list.firstChild!.content.content.map((node) => node.type.name)).toEqual(["paragraph", type.name]);
        }
      }
    });

    it.each(TASKS)(
      "opens $name with its tasks told from its plain items, and what it saved unchanged",
      async (list) => {
        await entries[entry](editable, list.html);
        expect(outline(editor!.state.doc)).toEqual(list.opened);
        const saved = editor!.getHTML();
        await act(async () => ref.current!.setEditorValue(saved));
        expect(editor!.getHTML()).toBe(saved);
      }
    );

    it.each([
      { html: `<ul><li>a ${DONE} b</li></ul>`, opened: "<ul><li><p>a ☑ b</p></li></ul>" },
      { html: `<ul><li>${MENTION}${DONE} b</li></ul>`, opened: `<ul><li><p>${MENTION}☑ b</p></li></ul>` },
      { html: `<ul><li>a<br>${DONE} b</li></ul>`, opened: "<ul><li><p>a<br>☑ b</p></li></ul>" },
    ])("makes no task of an item whose checkbox is not at its start: $html", async ({ html, opened }) => {
      await entries[entry](editable, html);
      expect(bare(editor!.getHTML())).toBe(opened);
    });
  });
});

type RichText = { name: string; input: string; sanitized: string; reserialized: string };
const { cases } = JSON.parse(readFileSync("../../../api/testdata/issue-richtext.json", "utf8")) as {
  cases: RichText[];
};

// The documents above, and those that the server is tested with: as others wrote them, as it stores them, and as the
// editor writes them back.
const DOCUMENTS = [
  ...STORED,
  ...LINKED_IMAGES,
  ...LAID_OUT,
  ...TASKS,
  ...[...BLOCKS_WITHOUT_A_NODE, ...CHECKBOXES].map(({ html }) => ({ name: html, html })),
  ...cases.flatMap(({ name, input, sanitized, reserialized }) =>
    [...new Set([input, sanitized, reserialized])].map((html, form) => ({ name: `${name} (${form + 1})`, html }))
  ),
];

describe.each(Object.keys(entries))("a document opened through %s", (entry) => {
  it.each(DOCUMENTS)("reports no change while the user only reads $name", async ({ html }) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"] });
    await entries[entry](true, html);
    const { view } = editor!;
    await act(async () => view.focus());
    // the caret in every place it can take, an image or a rule selected where it cannot stand in a text
    for (let position = 0; position <= view.state.doc.content.size; position++) {
      const { tr, doc } = view.state;
      view.dispatch(tr.setSelection(Selection.near(doc.resolve(position))));
    }
    await act(async () => editor!.commands.selectAll());
    await settle();
    await act(async () => view.dom.blur());
    await settle();
    expect(onChange).not.toHaveBeenCalled();
  });
});

const typeText = (text: string) =>
  act(async () => {
    const { from, to } = editor!.state.selection;
    editor!.view.dispatch(editor!.state.tr.insertText(text, from, to));
  });

/** The HTML the host was last told. */
const told = () => onChange.mock.lastCall?.[1];

// The editor writes the same document in other words: with its classes, a task as an item of a task list, what an image or
// a callout leaves out, and a link that looks and opens as its own do.
const IN_OTHER_WORDS =
  `<p>Status 🚀</p>\n<ul>\n  <li>${DONE} done</li>\n</ul>\n<image-component src="asset-1"></image-component>` +
  '<div data-block-type="callout-component"><p>Note</p></div>' +
  '<p><a href="https://x.test/a" class="btn" rel="author" target="_self">docs</a></p>';

const WAYS_BACK: Record<string, () => void> = {
  "deletes it": () => {
    const { from } = editor!.state.selection;
    editor!.view.dispatch(editor!.state.tr.delete(from - 1, from));
  },
  "undoes it": () => void editor!.commands.undo(),
};

describe.each(Object.keys(entries))("a document opened through %s", (entry) => {
  it.each(Object.keys(WAYS_BACK))("is again the HTML it was opened from when the user types and %s", async (way) => {
    await entries[entry](true, IN_OTHER_WORDS);
    await act(async () => editor!.commands.setTextSelection(7));
    expect(onChange).not.toHaveBeenCalled();
    await typeText("x");
    expect(told()).toBe(editor!.getHTML());
    await act(async () => WAYS_BACK[way]());
    expect(told()).toBe(IN_OTHER_WORDS);
    await typeText("y");
    expect(told()).toBe(editor!.getHTML());
    expect(told()).toContain('<p class="editor-paragraph-block">Statusy 🚀</p><ul class="');
    expect(told()).toMatch(
      /<a target="_blank" rel="noopener noreferrer nofollow" class="[^"]*" href="[^"]*">docs<\/a>/
    );
    expect(told()).not.toContain("btn");
  });

  it("loses the block ids it was once stored with when the user changes it, not before", async () => {
    const html =
      '<h2 class="editor-heading-block" data-id="h">Plan</h2><p class="editor-paragraph-block" data-id="p">text</p>';
    await entries[entry](true, html);
    expect(onChange).not.toHaveBeenCalled();
    await act(async () => editor!.commands.setTextSelection(5));
    await typeText("s");
    expect(told()).toBe('<h2 class="editor-heading-block">Plans</h2><p class="editor-paragraph-block">text</p>');
    await act(async () => editor!.commands.undo());
    expect(told()).toBe(html);
  });
});

it("keeps apart what the editors built in one task were opened from", async () => {
  const stored = ["<p>one</p>", "<p>two</p>"];
  const editors = await Promise.all(stored.map((content) => createEditor({ content })));
  expect(editors.map(getDocumentHTML)).toEqual(stored);
});

it("does not take a document that was not given as HTML for what an editor before it was opened from", async () => {
  const extensions = [CustomStarterKitExtension({ enableHistory: false }), StoredHTMLExtension()];
  const opened = [
    "<p>one</p>",
    { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "two" }] }] },
  ].map((content) => {
    const built = new Editor({ extensions, content });
    const html = getDocumentHTML(built);
    built.destroy();
    return bare(html);
  });
  expect(opened).toEqual(["<p>one</p>", "<p>two</p>"]);
});

it("ends undo at a replaced document, and undoes what is typed after it", async () => {
  await render({ editable: true, initialValue: "<p>mine</p>" });
  await act(async () => editor!.commands.setTextSelection(5));
  await typeText(" text");
  expect(editor!.can().undo()).toBe(true);
  await act(async () => ref.current!.setEditorValue("<p>theirs</p><p>more</p>"));
  expect([editor!.can().undo(), editor!.can().redo()]).toEqual([false, false]);
  await act(async () => editor!.commands.undo());
  expect(bare(editor!.getHTML())).toBe("<p>theirs</p><p>more</p>");

  await act(async () => editor!.commands.setTextSelection(7));
  await typeText("!");
  await act(async () => editor!.commands.undo());
  expect(bare(editor!.getHTML())).toBe("<p>theirs</p><p>more</p>");
  expect([editor!.can().undo(), editor!.can().redo()]).toEqual([false, true]);
  await act(async () => editor!.commands.redo());
  expect(bare(editor!.getHTML())).toBe("<p>theirs!</p><p>more</p>");
});

it.each([
  { name: "where it was", caret: 4, html: "<p>theirs</p><p>more</p>", expected: 4 },
  { name: "at the end of a shorter document", caret: 9, html: "<p>new</p>", expected: 4 },
  { name: "in the next text when a block starts there", caret: 7, html: "<p>four5</p><p>more</p>", expected: 8 },
])(
  "puts the caret $name when the document is replaced, and leaves the focus alone",
  async ({ caret, html, expected }) => {
    await render({ editable: true, initialValue: "<p>my own text</p>" });
    const outside = document.body.appendChild(document.createElement("input"));
    outside.focus();
    await act(async () => editor!.commands.setTextSelection(caret));
    await act(async () => {
      ref.current!.setEditorValue(html);
      // TipTap's focus command runs in a frame
      await new Promise(requestAnimationFrame);
    });
    expect([editor!.state.selection.from, editor!.state.selection.to]).toEqual([expected, expected]);
    expect(document.activeElement).toBe(outside);

    await act(async () => editor!.view.focus());
    await act(async () => ref.current!.setEditorValue(html));
    expect(editor!.view.hasFocus()).toBe(true);
  }
);

it("keeps the other plugins working through a replaced document", async () => {
  await render({ editable: true, initialValue: "<p>mine</p>" });
  const { plugins } = editor!.state;
  await act(async () => ref.current!.setEditorValue("<p>theirs</p><p></p>"));
  // the same plugins, not rebuilt: their views, such as a running image transfer, live on
  expect(editor!.state.plugins).toBe(plugins);
  await act(async () => editor!.commands.setTextSelection(9));
  expect(editor!.view.dom.querySelector("[data-placeholder]")).not.toBeNull();
});

it("tells the host about replaced content only when asked to, and clears to an empty paragraph", async () => {
  await render({ editable: true, initialValue: "<p>before</p>" });
  await act(async () => ref.current!.setEditorValue("<p>quiet</p>"));
  expect(editor!.getText()).toBe("quiet");
  expect(onChange).not.toHaveBeenCalled();
  await act(async () => ref.current!.setEditorValue("<p>told</p>", true));
  expect(onChange.mock.calls.map(([, html]) => html)).toEqual(["<p>told</p>"]);
  await act(async () => ref.current!.clearEditor());
  expect(bare(editor!.getHTML())).toBe("<p></p>");
  expect(onChange).toHaveBeenCalledTimes(1);
  // empty as the hosts write it, so that a text typed and deleted leaves nothing to send
  await typeText("x");
  await act(async () => WAYS_BACK["deletes it"]());
  expect(told()).toBe("<p></p>");
});

it.each(TASKS)("pastes the HTML of $name with its tasks told from its plain items", async ({ html, opened }) => {
  const pasted = await createEditor();
  pasteText(pasted, html, "text/html");
  expect(outline(pasted.state.doc)).toEqual(opened);
});

it.each([
  { images: "on", disabledExtensions: [], paragraphs: ["a", "b"] },
  { images: "off", disabledExtensions: ["image" as const], paragraphs: ["a b"] },
])("keeps the words around an image apart with images $images", async ({ disabledExtensions, paragraphs }) => {
  const content = '<p>a\n<img src="https://example.com/x.png">\nb</p>';
  const opened = await createEditor({ content, disabledExtensions });
  expect([...opened.view.dom.querySelectorAll("p")].map((paragraph) => paragraph.textContent)).toEqual(paragraphs);
});
