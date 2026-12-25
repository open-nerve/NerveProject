/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { GapCursor } from "@tiptap/pm/gapcursor";
import { NodeSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ADA, bare, createEditor, destroyEditors, selectBars, typeText } from "../editor-test-fixture";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

const MENTION = `<mention-component id="m1" entity_identifier="${ADA.id}" entity_name="user_mention"></mention-component>`;
const EMOJI = '<span data-name="smile" data-type="emoji">😄</span>';

const pressBackspace = ({ view }: Editor) =>
  view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Backspace", keyCode: 8, bubbles: true, cancelable: true })
  );

it("Backspace selects the table that a caret between two blocks is behind, and deletes none", async () => {
  const table = "<table><tbody><tr><td><p>a</p></td></tr></tbody></table>";
  const editor = await createEditor({ content: table + table });
  const { doc, tr } = editor.state;
  editor.view.dispatch(tr.setSelection(new GapCursor(doc.resolve(doc.firstChild!.nodeSize))));
  pressBackspace(editor);
  expect(editor.state.doc.childCount).toBe(doc.childCount);
  expect(editor.state.selection).toBeInstanceOf(NodeSelection);
});

// Behind a mention or an emoji that a right-to-left paragraph begins with, Firefox says that this is where it begins.
describe("Backspace where the browser says that the caret is at the start of the paragraph", () => {
  const open = async (content: string) => {
    const editor = await createEditor({ content });
    vi.spyOn(editor.view, "endOfTextblock").mockImplementation((dir) => dir === "backward");
    return editor;
  };

  it.each([
    { name: "the mention", stored: `${MENTION}| שלום`, left: " שלום" },
    { name: "one of two mentions", stored: `${MENTION}${MENTION}|שלום`, left: `${MENTION}שלום` },
    { name: "the emoji", stored: `${EMOJI}| שלום`, left: " שלום" },
    { name: "no text", stored: "ש|לום", left: "שלום" },
    { name: "what is selected, not what is", stored: `${MENTION}|ש|לום`, left: `${MENTION}לום` },
  ])("deletes $name before it", async ({ stored, left }) => {
    const editor = await open(`<p>${stored}</p>`);
    selectBars(editor);
    pressBackspace(editor);
    expect(bare(editor.getHTML())).toBe(`<p>${left}</p>`);
  });

  it("first takes back that a name became an emoji", async () => {
    const editor = await open("<p>| שלום</p>");
    selectBars(editor);
    typeText(editor, ":smile:");
    expect(editor.getHTML()).toContain("😄");
    pressBackspace(editor);
    expect(editor.getText()).toBe(":smile: שלום");
    pressBackspace(editor);
    expect(editor.getText()).not.toContain("😄");
  });
});
