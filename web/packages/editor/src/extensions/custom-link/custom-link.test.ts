/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { afterEach, expect, it } from "vitest";
import { createEditor, destroyEditors, pasteText, typeText } from "../../editor-test-fixture";

afterEach(() => {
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
