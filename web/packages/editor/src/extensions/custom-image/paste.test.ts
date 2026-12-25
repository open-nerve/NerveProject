/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, expect, it } from "vitest";
import { bare, createEditor, destroyEditors, pasteText } from "../../editor-test-fixture";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

/** The document after a paste into it, where `|` is. ProseMirror takes any slice, so what it made of it is checked. */
const paste = async (html: string, into: string) => {
  const editor = await createEditor({ content: into });
  let at = 0;
  editor.state.doc.descendants((node, pos) => {
    if (node.text?.includes("|")) at = pos + node.text.indexOf("|");
  });
  editor
    .chain()
    .deleteRange({ from: at, to: at + 1 })
    .setTextSelection(at)
    .run();
  pasteText(editor, html, "text/html");
  editor.state.doc.check();
  return bare(editor.getHTML()).replace(/ (?:style|colspan|rowspan|colwidth|background|data-[\w-]+)="[^"]*"/g, "");
};

// an image of another site, which is not taken over
const IMAGE = '<img src="https://example.com/x.png">';
const callout = (inner: string) => `<div data-block-type="callout-component">${inner}</div>`;
const table = (cells: string) => `<table><tbody><tr>${cells}</tr></tbody></table>`;
const list = (...items: string[]) => `<ul>${items.map((item) => `<li><p>${item}</p></li>`).join("")}</ul>`;

it.each([
  { pasted: table(`<td>${IMAGE}</td><td>x</td>`), left: `<p>ab</p>${table("<td><p></p></td><td><p>x</p></td>")}` },
  { pasted: table(`<td><p>${IMAGE}</p></td>`), left: `<p>ab</p>${table("<td><p></p></td>")}` },
  { pasted: table(`<td><a href="/">${IMAGE}</a></td>`), left: `<p>ab</p>${table("<td><p></p></td>")}` },
  { pasted: table(`<th>${IMAGE}</th><th>x</th>`), left: `<p>ab</p>${table("<th><p></p></th><th><p>x</p></th>")}` },
  { pasted: `<table><caption>${IMAGE}</caption></table>`, left: `<p>ab</p>${table("<td><p></p></td>")}` },
  // one row that was copied, which has no table around it
  { pasted: `<tr><td>x</td><td>${IMAGE}</td></tr>`, left: `<p>ab</p>${table("<td><p>x</p></td><td><p></p></td>")}` },
  {
    pasted: table(`<td><blockquote>${IMAGE}</blockquote></td>`),
    left: `<p>ab</p>${table("<td><blockquote><p></p></blockquote></td>")}`,
  },
  {
    pasted: `<p>x</p><blockquote>${IMAGE}</blockquote><p>y</p>`,
    left: "<p>abx</p><blockquote><p></p></blockquote><p>y</p>",
  },
  { pasted: `<p>x</p>${callout(IMAGE)}<p>y</p>`, left: "<p>abx</p><div><p></p></div><p>y</p>" },
  {
    pasted: `<ul><li>x<blockquote>${IMAGE}</blockquote></li><li>y</li></ul>`,
    left: "<p>abx</p><blockquote><p></p></blockquote><ul><li><p>y</p></li></ul>",
  },
  {
    pasted: `<ul><li>x<ul><li>${IMAGE}</li><li>y</li></ul></li></ul>`,
    left: "<p>abx</p><ul><li><p></p></li><li><p>y</p></li></ul>",
  },
])("completes what held nothing but an image that is not pasted: $pasted", async ({ pasted, left }) => {
  expect(await paste(pasted, "<p>ab|</p>")).toBe(left);
});

it.each([
  { pasted: IMAGE, after: "<p>ab</p>", alone: "<p></p>" },
  { pasted: `<p>x</p><blockquote>${IMAGE}</blockquote>`, after: "<p>abx</p>", alone: "<p>x</p>" },
  { pasted: `<blockquote>${IMAGE}</blockquote><p>x</p>`, after: "<p>ab</p><p>x</p>", alone: "<p>x</p>" },
  { pasted: `<p>x</p>${callout(IMAGE)}`, after: "<p>abx</p>", alone: "<p>x</p>" },
  { pasted: `<ul><li>x</li><li>${IMAGE}</li></ul>`, after: "<p>abx</p>", alone: "<ul><li><p>x</p></li></ul>" },
  {
    pasted: `<ul><li>${IMAGE}</li><li>x</li></ul>`,
    after: "<p>ab</p><ul><li><p>x</p></li></ul>",
    alone: "<ul><li><p>x</p></li></ul>",
  },
  {
    pasted: `<ul><li>x<ul><li>${IMAGE}</li></ul></li></ul>`,
    after: "<p>abx</p>",
    alone: "<ul><li><p>x</p></li></ul>",
  },
  // the item goes on behind its image, and starts with a paragraph as each does
  {
    pasted: `${IMAGE}<ul><li><p></p>${IMAGE}<blockquote>x</blockquote></li></ul>`,
    after: "<p>ab</p><ul><li><p></p><blockquote><p>x</p></blockquote></li></ul>",
    alone: "<ul><li><p></p><blockquote><p>x</p></blockquote></li></ul>",
  },
  // an empty paragraph that was copied is no such thing
  { pasted: "<p>x</p><p></p>", after: "<p>abx</p><p></p>", alone: "<p>x</p><p></p>" },
])("leaves nothing at the ends of a paste for the images there: $pasted", async ({ pasted, after, alone }) => {
  expect(await paste(pasted, "<p>ab|</p>")).toBe(after);
  expect(await paste(pasted, "<p>|</p>")).toBe(alone);
});

it.each([
  { behind: callout("<p>x</p>"), into: "<p>|</p>", left: "<div><p>x</p></div>" },
  { behind: callout("<p>x</p>"), into: "<p>|ab</p>", left: "<div><p>xab</p></div>" },
  { behind: "<h1>x</h1>", into: list("ab", "|"), left: "<ul><li><p>ab</p></li><li><p></p><h1>x</h1></li></ul>" },
  { behind: "<h1>x</h1>", into: list("|ab", "cd"), left: "<ul><li><p></p><h1>xab</h1></li><li><p>cd</p></li></ul>" },
])("takes the block behind such a one whole: $behind into $into", async ({ behind, into, left }) => {
  expect(await paste(`<blockquote>${IMAGE}</blockquote>${behind}`, into)).toBe(left);
});

// The items of a list go on in the list that they are pasted into, as they do without an image before or behind them.
it.each([
  { into: list("|", "cd"), first: list("x", "cd"), last: list("x", "cd") },
  { into: list("|ab", "cd"), first: list("xab", "cd"), last: list("x", "ab", "cd") },
  { into: list("a|b", "cd"), first: list("a", "xb", "cd"), last: list("ax", "b", "cd") },
  { into: list("ab|", "cd"), first: list("ab", "x", "cd"), last: list("abx", "cd") },
  { into: list("cd", "ab|"), first: list("cd", "ab", "x"), last: list("cd", "abx") },
])("goes on in a list for a list that starts or ends with such an item: $into", async ({ into, first, last }) => {
  expect(await paste(`<ul><li>${IMAGE}</li><li>x</li></ul>`, into)).toBe(first);
  expect(await paste(`<ul><li>x</li><li>${IMAGE}</li></ul>`, into)).toBe(last);
});

it("does not split an item for a list with an image on either side", async () => {
  const pasted = `${IMAGE}<ul><li>x</li><li>${IMAGE}</li></ul>`;
  expect(await paste(pasted, list("|ab", "cd"))).toBe(list("x", "ab", "cd"));
});
