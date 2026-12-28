// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { isWrittenAs } from "./nerve-writing";

// What the editor writes, and what nerve makes of it: both are held to it on their own side too (issue-richtext.json).
type Case = { name: string; input: string; sanitized: string; editor_document?: object };
const { cases } = JSON.parse(readFileSync("../../../api/testdata/issue-richtext.json", "utf8")) as { cases: Case[] };
const ofEditor = cases.filter((one) => one.editor_document);
const everything = ofEditor.find(({ name }) => name === "all-editor-nodes-and-marks")!;

it("takes what nerve stores of a text of the editor's for that text, whatever the text has in it", () => {
  expect(ofEditor.length).toBeGreaterThan(1);
  expect(everything.sanitized, "written another way").not.toBe(everything.input);
  for (const { name, input, sanitized } of ofEditor) expect(isWrittenAs(input, sanitized), name).toBe(true);
});

it.each([
  ["another spelling of a style", '<p style="text-align: center;">a</p>', '<p style="text-align:center">a</p>'],
  ["the editor's own classes", '<p class="editor-paragraph-block">a</p>', "<p>a</p>"],
  ["a style of nothing", '<p style="">a</p>', "<p>a</p>"],
  ["the attributes in another order", '<a href="/x" title="t">a</a>', '<a title="t" href="/x">a</a>'],
  ["an address escaped", '<a href="https://x.test/é a">a</a>', '<a href="https://x.test/%C3%A9%20a">a</a>'],
  ["a character as an entity", '<p title="&quot;">a &amp; b&nbsp;c</p>', '<p title="&#34;">a &#38; b\u00a0c</p>'],
  ["a place to break a word", "<p>\n<wbr>a</p>", "<p>\na</p>"],
])("takes %s for the same", (_what, sent, stored) => {
  expect(isWrittenAs(sent, stored)).toBe(true);
});

const list = (checked: string) => `<ul><li data-checked="${checked}"><p>a</p></li></ul>`;
it.each([
  ["a link on words that had none", "<p>See the plan</p>", '<p>See the <a href="https://x.test/">plan</a></p>'],
  ["a link to elsewhere", '<a href="https://x.test/a">a</a>', '<a href="https://x.test/b">a</a>'],
  ["bold", "<p>a b</p>", "<p>a <strong>b</strong></p>"],
  ["bold on other words", "<p><b>a</b> b</p>", "<p>a <b>b</b></p>"],
  ["a heading of a paragraph", "<p>a</p>", "<h2>a</h2>"],
  ["one paragraph of two", "<p>a</p><p>b</p>", "<p>ab</p>"],
  ["another alignment", '<p style="text-align: center">a</p>', '<p style="text-align: right">a</p>'],
  ["another colour", '<span data-text-color="#123456">a</span>', '<span data-text-color="peach">a</span>'],
  ["a task done", list("false"), list("true")],
  ["another picture", '<image-component src="/a"></image-component>', '<image-component src="/b"></image-component>'],
  [
    "a mention of another",
    '<mention-component entity_identifier="a"></mention-component>',
    '<mention-component entity_identifier="b"></mention-component>',
  ],
  ["other words", "<p>a</p>", "<p>b</p>"],
])("does not take %s for the same", (_what, sent, stored) => {
  expect(isWrittenAs(sent, stored)).toBe(false);
});

it("takes nothing but a text for a text", () => {
  expect([isWrittenAs(undefined, undefined), isWrittenAs(undefined, ""), isWrittenAs("", undefined)]).toEqual([
    true,
    false,
    false,
  ]);
});
