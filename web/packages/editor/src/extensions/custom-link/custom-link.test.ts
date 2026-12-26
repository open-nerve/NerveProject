/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { afterEach, expect, it, vi } from "vitest";
import { bare, createEditor, destroyEditors, pasteText, typeText } from "../../editor-test-fixture";

afterEach(() => {
  vi.restoreAllMocks();
  destroyEditors();
  document.body.replaceChildren();
});

const links = (editor: Editor) =>
  Array.from(editor.view.dom.querySelectorAll("a"), (link) => [link.textContent, link.getAttribute("href")]);

// The server drops a link with a protocol of its own choosing and keeps the text. No way of writing one may show a link
// that is gone after the save.
const REFUSED = "ftp://files.example.com/x";
const KEPT = "https://example.com/x";

it("links a typed address only when the server keeps it", async () => {
  const editor = await createEditor();
  typeText(editor, `${REFUSED} ${KEPT} end`);
  expect(editor.getText()).toBe(`${REFUSED} ${KEPT} end`);
  expect(links(editor)).toEqual([[KEPT, KEPT]]);
});

it("links an address in pasted text only when the server keeps it", async () => {
  const editor = await createEditor();
  pasteText(editor, `${REFUSED} and ${KEPT} and [files](${REFUSED})`);
  expect(editor.getText()).toBe(`${REFUSED} and ${KEPT} and files`);
  expect(links(editor)).toEqual([[KEPT, KEPT]]);
});

it("types what follows a pasted address outside its link, also right before a text", async () => {
  const editor = await createEditor({ content: "<p>a说明</p>" });
  editor.commands.setTextSelection(2);
  pasteText(editor, `x\n\nsee ${KEPT}`);
  typeText(editor, "。");
  expect(editor.state.selection.$from.nodeBefore).toMatchObject({ text: "。", marks: [] });
});

it("links no address typed in inline code", async () => {
  const editor = await createEditor({ content: "<p>run <code>curl </code></p>" });
  editor.commands.setTextSelection(10);
  typeText(editor, `${KEPT} `);
  expect(editor.view.dom.querySelector("code")!.textContent).toBe(`curl ${KEPT} `);
  expect(links(editor)).toEqual([]);
});

const code = (editor: Editor) => Array.from(editor.view.dom.querySelectorAll("code"), (element) => element.textContent);

it.each([
  { pasted: `\`${KEPT}\``, inCode: [KEPT], linked: [] },
  { pasted: `\`curl ${KEPT} -d 1\``, inCode: [`curl ${KEPT} -d 1`], linked: [] },
  { pasted: `<code>${KEPT}</code>`, type: "text/html", inCode: [KEPT], linked: [] },
  { pasted: `\`${KEPT}\` and ${KEPT}`, inCode: [KEPT], linked: [[KEPT, KEPT]] },
  { pasted: `[\`foo()\`](${KEPT})`, inCode: ["foo()"], linked: [["foo()", KEPT]] },
  {
    pasted: `<a href="${KEPT}"><code>foo()</code></a>`,
    type: "text/html",
    inCode: ["foo()"],
    linked: [["foo()", KEPT]],
  },
  { pasted: `[\`https://a.test\`](${KEPT})`, inCode: ["https://a.test"], linked: [["https://a.test", KEPT]] },
])("links code pasted as $pasted only where its author did", async ({ pasted, type, inCode, linked }) => {
  const editor = await createEditor();
  pasteText(editor, pasted, type);
  expect(code(editor)).toEqual(inCode);
  expect(links(editor)).toEqual(linked);
});

it("keeps the text of a pasted anchor whose address the server refuses", async () => {
  const editor = await createEditor();
  pasteText(
    editor,
    `<p><a href="${REFUSED}">files</a> <a href="${KEPT}">site</a> <a href="/x">here</a></p>`,
    "text/html"
  );
  expect(editor.getText()).toBe("files site here");
  expect(links(editor)).toEqual([
    ["site", KEPT],
    ["here", "/x"],
  ]);
});

it.each([
  { over: "this", address: KEPT, text: "read this", expected: [["this", KEPT]] },
  { over: "<code>this</code>", address: KEPT, text: "read this", expected: [["this", KEPT]] },
  { over: "this", address: REFUSED, text: `read ${REFUSED}`, expected: [] },
])("pastes $address over the selected $over", async ({ over, address, text, expected }) => {
  const editor = await createEditor({ content: `<p>read ${over}</p>` });
  editor.commands.setTextSelection({ from: 6, to: 10 });
  pasteText(editor, address);
  expect(editor.getText()).toBe(text);
  expect(links(editor)).toEqual(expected);
});

// As another page or an API client may have written it.
const DRESSED = `<a href="${KEPT}" class="btn fixed" rel="opener" target="_self">docs</a>`;

const attributes = (editor: Editor) =>
  Array.from(editor.view.dom.querySelector("a")!.attributes, ({ name, value }) => [name, value]);

const stored = (editable: boolean) => () => createEditor({ content: `<p>see ${DRESSED}</p>`, editable });

it.each([
  { how: "a stored link", open: stored(true) },
  { how: "a stored link where nothing is edited", open: stored(false) },
  {
    how: "a pasted link",
    open: async () => {
      const editor = await createEditor();
      pasteText(editor, `<p>see ${DRESSED}</p>`, "text/html");
      return editor;
    },
  },
])("gives $how the class, rel and target of the editor's own", async ({ open }) => {
  const own = await createEditor({ content: `<p>see <a href="${KEPT}">docs</a></p>` });
  expect(attributes(await open())).toEqual(attributes(own));
});

/** What a click there opens. The page has no layout here, by which ProseMirror would tell where it is in the text. */
const click = (editor: Editor, element: Element) => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  vi.spyOn(editor.view, "posAtCoords").mockReturnValue({ pos: editor.view.posAtDOM(element, 0), inside: -1 });
  for (const type of ["mousedown", "mouseup"])
    element.dispatchEvent(new MouseEvent(type, { button: 0, bubbles: true, cancelable: true }));
  return open.mock.calls;
};

const OPENED = [[KEPT, "_blank", "noopener,noreferrer"]];

it.each([
  { on: "a", content: `<p>see <a href="${KEPT}">docs</a></p>`, opened: OPENED },
  { on: "a", content: `<p>see ${DRESSED}</p>`, opened: OPENED },
  { on: "code", content: `<p>see <a href="${KEPT}"><code>docs</code></a></p>`, opened: OPENED },
  { on: "strong", content: `<p>see <a href="${KEPT}">the <strong>docs</strong></a></p>`, opened: OPENED },
  { on: "code", content: `<p>see <a href="${KEPT}"><strong><code>docs</code></strong></a></p>`, opened: OPENED },
  { on: "code", content: `<p><code>docs</code> <a href="${KEPT}">here</a></p>`, opened: [] },
])("opens a link that is clicked on anywhere in it, and nothing else: $content", async ({ on, content, opened }) => {
  const editor = await createEditor({ content });
  expect(click(editor, editor.view.dom.querySelector(on)!)).toEqual(opened);
});

it("opens nothing for a click on what the click has the editor take out of the page", async () => {
  const editor = await createEditor({ content: "<p>run <code>ls</code></p>" });
  editor.commands.setTextSelection(7);
  // drawn at the end of the code while the caret is in it; the click takes the caret out of the code first
  const cursor = editor.view.dom.querySelector(".fake-cursor")!;
  expect(click(editor, cursor)).toEqual([]);
  expect(cursor.isConnected).toBe(false);
});

it("opens no link that the editor itself is in", async () => {
  const editor = await createEditor({ content: "<p>see docs</p>" });
  const around = document.createElement("a");
  around.href = KEPT;
  editor.view.dom.replaceWith(around);
  around.append(editor.view.dom);
  expect(click(editor, editor.view.dom.querySelector("p")!)).toEqual([]);
});

it.each(["a", "code"])(
  "leaves a click on a link to the browser where nothing is edited, which opens it itself: %s",
  async (on) => {
    const editor = await createEditor({
      content: `<p>see <a href="${KEPT}">the <code>docs</code></a></p>`,
      editable: false,
    });
    expect(click(editor, editor.view.dom.querySelector(on)!)).toEqual([]);
  }
);

// What Word, Excel and Google Docs say of a link, as ProseMirror passes it on: with the rules of their style sheets in
// the elements.
it.each([
  {
    from: "Word",
    html: '<p>See <a href="https://x.test/a" style="text-decoration: underline">the <b>site</b></a>, <u>marked</u></p>',
    left: '<p>See <a href="https://x.test/a">the <strong>site</strong></a>, <u>marked</u></p>',
  },
  {
    from: "Excel",
    html: '<table><tbody><tr><td style="text-decoration: underline"><a href="https://x.test/a">site</a></td><td style="text-decoration: underline">plain</td></tr></tbody></table>',
    left: '<table><tbody><tr><td><p><a href="https://x.test/a">site</a></p></td><td><p><u>plain</u></p></td></tr></tbody></table>',
  },
  {
    from: "Google Docs",
    html: '<p><a href="https://x.test/a" style="text-decoration: none"><span style="text-decoration: underline">site</span></a></p>',
    left: '<p><a href="https://x.test/a"><span>site</span></a></p>',
  },
])("has a pasted link underlined once, as the editor does it itself: $from", async ({ html, left }) => {
  const editor = await createEditor({ content: "<p></p>" });
  pasteText(editor, html, "text/html");
  expect(bare(editor.getHTML()).replace(/ (?:style|colspan|rowspan|colwidth)="[^"]*"/g, "")).toBe(left);
});
