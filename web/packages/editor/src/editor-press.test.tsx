/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Editor } from "@tiptap/core";
import { afterEach, beforeEach, expect, it } from "vitest";
import { LiteTextEditorWithRef } from "@/components/editors";
import { ADA, getEditorMetaData, typeText } from "./editor-test-fixture";

// Where the caret is after a press on what is no text: a name that is mentioned, a to-do's checkbox.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const TASK = '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Do</p></li></ul>';
const MENTION = `<mention-component id="m1" entity_identifier="${ADA.id}" entity_name="user_mention"></mention-component>`;
const CONTENT = `<p>First</p>${TASK}<p>See ${MENTION} later</p>`;

const mentionHandler = {
  getMentionedEntityDetails: () => ({ display_name: ADA.display_name }),
  renderComponent: () => <b>@Ada</b>,
};
const noExtensionsDisabled: never[] = [];

let host: HTMLElement;
let root: Root;
beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

async function mount(editable = true) {
  await act(async () =>
    root.render(
      <LiteTextEditorWithRef
        id="press"
        editable={editable}
        disabledExtensions={noExtensionsDisabled}
        label="Text"
        getEditorMetaData={getEditorMetaData}
        initialValue={CONTENT}
        mentionHandler={mentionHandler}
      />
    )
  );
  const { editor } = host.querySelector<HTMLElement & { editor: Editor }>(".ProseMirror")!;
  return editor;
}
const tick = () => act(async () => host.querySelector<HTMLInputElement>("input[type=checkbox]")!.click());
const caretIn = ({ state: { selection } }: Editor) => {
  const text = selection.$from.parent.textContent;
  return `${text.slice(0, selection.$from.parentOffset)}|${text.slice(selection.$from.parentOffset)}`;
};

it("a to-do ticked while the focus is elsewhere takes the caret to the end of what it says", async () => {
  const editor = await mount();
  expect(caretIn(editor)).toBe("|First");
  await tick();
  expect(caretIn(editor)).toBe("Do|");
  expect(editor.getHTML()).toContain('data-checked="true"');
});

it("one pressed in a text that is only read stays as it is, and so does the caret", async () => {
  const editor = await mount(false);
  await tick();
  expect(caretIn(editor)).toBe("|First");
  expect(editor.getHTML()).toContain('data-checked="false"');
});

it("one ticked in an editor that has the focus leaves the caret where it is", async () => {
  const editor = await mount();
  editor.view.focus();
  await tick();
  expect(caretIn(editor)).toBe("|First");
  expect(editor.getHTML()).toContain('data-checked="true"');
});

/** What the browser does by itself in a name that is pressed on; the name's text is still selected if ProseMirror let it be. */
async function selectInName(editor: Editor, from: number, to: number) {
  editor.view.focus();
  const name = host.querySelector("b")!.firstChild!;
  await act(async () => {
    document.getSelection()!.setBaseAndExtent(name, from, name, to);
    document.dispatchEvent(new Event("selectionchange"));
  });
  return document.getSelection()!.anchorNode === name;
}

it("the browser's caret in a mention's name, where nothing can be typed, goes beside the mention", async () => {
  const editor = await mount();
  expect(await selectInName(editor, 2, 2)).toBe(false);
  typeText(editor, "X");
  expect(editor.getText()).toMatch(/^First\n[^X]*See @AdaX later$/);
});

it("letters selected in a mention's name, to be copied, stay so", async () => {
  expect(await selectInName(await mount(), 1, 4)).toBe(true);
});
