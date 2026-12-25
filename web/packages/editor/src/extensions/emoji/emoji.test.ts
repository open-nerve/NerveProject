/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { bare, createEditor, destroyEditors, selectBars, typeText } from "../../editor-test-fixture";
import type { EmojiOptions } from "./emoji";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

const open = async (content: string) => {
  const editor = await createEditor({ content });
  editor.view.focus();
  selectBars(editor);
  return editor;
};

const emoji = (name: string, shown: string) => `<span data-name="${name}" data-type="emoji">${shown}</span>`;

// without the \uFE0F, these are the black heart and the plain digit of a text font
it.each([
  { name: "heart", shown: "\u2764\uFE0F" },
  { name: "one", shown: "1\uFE0F\u20E3" },
  { name: "rocket", shown: "🚀" },
])("draws :$name: in color, typed or stored", async ({ name, shown }) => {
  const typed = await open("<p>|</p>");
  typeText(typed, `:${name}:`);
  expect(bare(typed.getHTML())).toBe(`<p>${emoji(name, shown)}</p>`);
  expect(typed.getText()).toBe(shown);
  const stored = await open(`<p>${emoji(name, shown.replace("\uFE0F", ""))}|</p>`);
  expect(bare(stored.getHTML())).toBe(`<p>${emoji(name, shown)}</p>`);
});

/** What the menu does with the one that is picked. */
const pick = (editor: Editor, typed: string) => {
  typeText(editor, typed);
  const { from: to } = editor.state.selection;
  const { suggestion } = editor.extensionManager.extensions.find(({ name }) => name === "emoji")!
    .options as EmojiOptions;
  suggestion.command!({ editor, range: { from: to - typed.length, to }, props: { name: "rocket" } });
};

const ROCKET = emoji("rocket", "🚀");
const WAYS = [
  { way: "by its name", act: (editor: Editor) => typeText(editor, ":rocket:"), left: ROCKET },
  { way: "from the menu", act: (editor: Editor) => pick(editor, ":roc"), left: `${ROCKET} ` },
  { way: "as an emoticon", act: (editor: Editor) => typeText(editor, " :D "), left: ` ${emoji("smile", "😄")} ` },
];
const TEXTS = [
  { name: "a link", around: (text: string) => `<a href="https://x.test/a">${text}</a>` },
  { name: "bold text", around: (text: string) => `<strong>${text}</strong>` },
  { name: "an inline tag", around: (text: string) => `<small>${text}</small>` },
];

describe.each(TEXTS)("in $name", ({ around }) => {
  it.each(WAYS)("an emoji put in $way stays in it, and so does what is typed next", async ({ act, left }) => {
    const editor = await open(`<p>${around("a|b")}</p>`);
    act(editor);
    typeText(editor, "x");
    expect(bare(editor.getHTML())).toBe(`<p>${around(`a${left}xb`)}</p>`);
  });
});

it.each(WAYS)("an emoji put in $way takes on what was chosen for the text", async ({ act, left }) => {
  const editor = await open("<p>a|</p>");
  editor.commands.toggleBold();
  act(editor);
  typeText(editor, "x");
  expect(bare(editor.getHTML())).toBe(`<p>a<strong>${left}x</strong></p>`);
});
