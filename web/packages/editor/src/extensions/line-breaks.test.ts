/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { afterEach, expect, it } from "vitest";
import { getEditorMenuItems } from "@/components/menus";
import { getSlashCommandFilteredSections } from "@/extensions/slash-commands/command-items-list";
import { insertTableCommand } from "@/helpers/editor-commands";
import { createEditor, destroyEditors, pasteText } from "../editor-test-fixture";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

const LINES = "line one\n  line two\n\nline four";
const BROKEN = "line one<br>  line two<br><br>line four";
const CONTENT = `<p>x</p><pre><code>${LINES}</code></pre>`;
const IN_CODE = 8;

const bare = (html: string) => html.replace(/ (?:class|data-id|data-tight)="[^"]*"/g, "");
const press = (editor: Editor, key: string, keyCode: number) =>
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { key, keyCode, ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })
  );

// A line break is a character in code alone. Anywhere else the next reading of the saved HTML folds it into a space.
const expectNoLiteralLineBreak = async (editor: Editor, action: string) => {
  const saved = editor.getHTML();
  expect(saved.replace(/<pre.*?<\/pre>/gs, ""), action).not.toMatch(/[\r\n]/);
  expect((await createEditor({ content: saved })).getHTML(), action).toBe(saved);
};

it.each([
  { key: "bulleted-list", opened: `<ul><li><p>${BROKEN}</p></li></ul>` },
  { key: "numbered-list", opened: `<ol><li><p>${BROKEN}</p></li></ol>` },
  {
    key: "to-do-list",
    opened: `<ul data-type="taskList"><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>${BROKEN}</p></div></li></ul>`,
  },
  { key: "text", opened: `<p>${BROKEN}</p>` },
  { key: "h2", opened: `<h2>${BROKEN}</h2>` },
])("keeps the lines of code that becomes $key", async ({ key, opened }) => {
  const editor = await createEditor({ content: CONTENT });
  editor.commands.setTextSelection(IN_CODE);
  const item = getEditorMenuItems(editor).find((candidate) => candidate.key === key)!;
  item.command({} as never);
  expect(bare(editor.getHTML())).toBe(`<p>x</p>${opened}`);
  await expectNoLiteralLineBreak(editor, key);

  editor.commands.undo();
  expect(bare(editor.getHTML()), "one step back is the code").toBe(CONTENT);
});

it("leaves no literal line break outside code, whichever block the toolbar or the slash menu makes of it", async () => {
  const keys = getSlashCommandFilteredSections({ disabledExtensions: [] })({ query: "" })
    .flatMap((section) => section.items)
    .map((item) => item.key)
    .filter((key) => !["image", "emoji"].includes(key));
  expect(keys).toEqual(expect.arrayContaining(["text", "h1", "bulleted-list", "quote", "table", "callout"]));
  for (const key of keys) {
    // oxlint-disable-next-line no-await-in-loop -- one editor after the other
    const editor = await createEditor({ content: CONTENT });
    editor.commands.setTextSelection(IN_CODE);
    const slash = getSlashCommandFilteredSections({ disabledExtensions: [] })({ query: "" })
      .flatMap((section) => section.items)
      .find((item) => item.key === key)!;
    slash.command({ editor, range: { from: IN_CODE, to: IN_CODE } });
    // oxlint-disable-next-line no-await-in-loop -- one editor after the other
    await expectNoLiteralLineBreak(editor, `slash ${key}`);
  }
});

it.each<{ action: string; act: (editor: Editor) => void }>([
  { action: "the bullet list shortcut", act: (editor) => press(editor, "8", 56) },
  { action: "the ordered list shortcut", act: (editor) => press(editor, "7", 55) },
  { action: "the task list shortcut", act: (editor) => press(editor, "9", 57) },
  { action: "a table inserted into code", act: (editor) => insertTableCommand(editor) },
  {
    action: "a deletion from a paragraph into code",
    act: (editor) => editor.chain().setTextSelection({ from: 2, to: IN_CODE }).deleteSelection().run(),
  },
  {
    action: "typing over a selection that ends in code",
    act: (editor) => editor.view.dispatch(editor.state.tr.insertText("typed", 2, IN_CODE)),
  },
  {
    action: "lines copied out of code and pasted into a paragraph",
    act: (editor) => {
      editor.commands.setTextSelection({ from: 5, to: 25 });
      const copied = editor.view.serializeForClipboard(editor.state.selection.content()).dom.innerHTML;
      editor.commands.setTextSelection(2);
      pasteText(editor, copied, "text/nerve-editor-html");
      expect(editor.state.doc.firstChild!.childCount).toBeGreaterThan(1);
    },
  },
])("leaves no literal line break outside code after $action", async ({ action, act }) => {
  const editor = await createEditor({ content: CONTENT });
  editor.commands.setTextSelection(IN_CODE);
  act(editor);
  await expectNoLiteralLineBreak(editor, action);
});
