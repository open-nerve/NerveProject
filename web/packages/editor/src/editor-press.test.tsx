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

const nameText = () => host.querySelector("b")!.firstChild!;
/** What the browser selects by itself as the pointer goes over a name. Says whether ProseMirror has let that be. */
async function select(editor: Editor, from: [Node, number], to: [Node, number]) {
  editor.view.focus();
  await act(async () => {
    document.getSelection()!.setBaseAndExtent(...from, ...to);
    document.dispatchEvent(new Event("selectionchange"));
  });
  return document.getSelection()!.anchorNode === from[0];
}
/** The pointer lets go, over the name. */
const letGo = () =>
  act(async () => nameText().parentElement!.dispatchEvent(new MouseEvent("mouseup", { bubbles: true })));

it("the browser's caret in a mention's name, where nothing can be typed, goes beside the mention", async () => {
  const editor = await mount();
  expect(await select(editor, [nameText(), 2], [nameText(), 2])).toBe(false);
  await letGo();
  typeText(editor, "X");
  expect(editor.getText()).toMatch(/^First\n[^X]*See @AdaX later$/);
});

it("a press let go of before the page has said where its caret is does not select the mention", async () => {
  const editor = await mount();
  editor.view.focus();
  document.getSelection()!.collapse(nameText(), 2);
  await letGo();
  expect(editor.state.selection.empty).toBe(true);
});

it("letters picked in a mention's name have the whole mention selected, which what is typed next replaces", async () => {
  const editor = await mount();
  await select(editor, [nameText(), 1], [nameText(), 4]);
  await letGo();
  typeText(editor, "X");
  expect(editor.getText()).toMatch(/^First\n[^X]*See X later$/);
});

it("a selection from the text before it into the name stays that", async () => {
  const editor = await mount();
  const see = host.querySelector("b")!.closest("p")!.firstChild!;
  await select(editor, [see, 1], [nameText(), 4]);
  await letGo();
  typeText(editor, "X");
  expect(editor.getText()).toMatch(/^First\n[^X]*SX later$/);
});

it("in a text that is only read, letters picked in the name stay selected, to be copied", async () => {
  const editor = await mount(false);
  expect(await select(editor, [nameText(), 1], [nameText(), 4])).toBe(true);
  await letGo();
  expect(document.getSelection()!.toString()).toBe("Ada");
});
