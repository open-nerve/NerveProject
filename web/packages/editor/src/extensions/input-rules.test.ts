/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, it } from "vitest";
import { bare, createEditor, destroyEditors, typeText } from "../editor-test-fixture";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

// no member of the workspace, so its name is its id
const mention = (id: string) =>
  `<mention-component id="${id}" entity_identifier="gone" entity_name="user_mention"></mention-component>`;
const EMOJI = '<span data-name="smile" data-type="emoji">😄</span>';

const typeAfter = async (content: string, typed: string) => {
  const editor = await createEditor({ content: `<p>${content}</p>` });
  editor.commands.focus("end");
  typeText(editor, typed);
  return editor;
};

describe.each([
  { mark: "**", tag: "strong" },
  { mark: "__", tag: "strong" },
  { mark: "*", tag: "em" },
  { mark: "_", tag: "em" },
  { mark: "~~", tag: "s" },
])("text typed between $mark", ({ mark, tag }) => {
  it.each([
    `ask ${mention("Ada")} now`,
    `ask ${mention("Ada")} and ${mention("Grace Hopper")}`,
    `ask ${mention("a*b_c~d")} now`,
    mention("Ada"),
    `ask ${EMOJI} now`,
    `${EMOJI}${EMOJI}`,
    "ask<br>now",
  ])(`is all <${tag}>, and nothing around it changes: %s`, async (text) => {
    const editor = await typeAfter(`hello world ${mark}${text}`, `${mark} x`);
    expect(bare(editor.getHTML())).toBe(`<p>hello world <${tag}>${text}</${tag}> x</p>`);
  });
});

// What a mention shows is no text that was typed.
it.each([
  { name: "Smith Jr.", typed: "..", left: ".." },
  { name: "a-", typed: "-", left: "-" },
  { name: "a-", typed: ">", left: "&gt;" },
  { name: "a(c", typed: ")", left: ")" },
  { name: "a 1/2", typed: " ", left: " " },
  { name: "a 9", typed: "x3", left: "x3" },
  { name: "a:smile", typed: ":", left: ":" },
  { name: "a :", typed: ") ", left: ") " },
  { name: "Ada", typed: "--", left: "—" },
  { name: "Ada", typed: " :smile:", left: ` ${EMOJI}` },
])("$typed behind the mention of $name becomes $left", async ({ name, typed, left }) => {
  const editor = await typeAfter(mention(name), typed);
  expect(bare(editor.getHTML())).toBe(`<p>${mention(name)}${left}</p>`);
});

it("takes a correction of the spelling earlier in the line for no typing", async () => {
  const { state, view } = await typeAfter("teh *a*", "");
  const correct = () => state.tr.insertText("the", 1, 4);
  if (!view.someProp("handleTextInput", (handle) => handle(view, 1, 4, "the", correct))) view.dispatch(correct());
  expect(view.state.doc.textContent).toBe("the *a*");
  expect(view.state.doc.firstChild!.childCount).toBe(1);
});
