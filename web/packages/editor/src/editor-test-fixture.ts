/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import type { EditorProps } from "@tiptap/pm/view";
import { CoreEditorExtensions } from "@/extensions/extensions";
import { SideMenuExtension } from "@/extensions/side-menu";
import { SlashCommands } from "@/extensions/slash-commands";
import { CoreEditorProps } from "@/props";
import { CORE_EXTENSIONS } from "@/constants/extension";
import type { EditorImages, TExtensions, TMentionHandler } from "@/types";

export const ADA = { id: "user-ada", display_name: "Ada", url: "/profile/user-ada" };

const mentionHandler: TMentionHandler = {
  getMentionedEntityDetails: (id) => (id === ADA.id ? { display_name: ADA.display_name } : undefined),
  renderComponent: () => null,
};

export const getEditorMetaData = () => ({
  file_assets: [{ id: "asset-1", name: "diagram.png", url: "https://files.example/asset-1" }],
  user_mentions: [ADA],
});

const openEditors: Editor[] = [];

export function destroyEditors() {
  for (const editor of openEditors.splice(0)) editor.destroy();
}

/** HTML without what the editor adds to the bare HTML it opens: classes, how a link opens. */
export const bare = (html: string) => html.replace(/ (?:class|data-tight|spellcheck|target|rel)="[^"]*"/g, "");

/**
 * Typed text, delivered as ProseMirror's DOM observer delivers it: each character goes to the handleTextInput props (the
 * input rules) and is inserted at the selection when none of them takes it.
 */
export const typeText = (editor: Editor, text: string) => {
  for (const character of text) {
    const { view } = editor;
    const { selection, tr } = view.state;
    const { from, to } = selection;
    // where the selection is not in a text, a text comes around what is typed, and the caret goes into it
    const insert = () =>
      selection instanceof TextSelection ? tr.insertText(character, from, to) : tr.insertText(character);
    if (!view.someProp("handleTextInput", (handle) => handle(view, from, to, character, insert))) {
      view.dispatch(insert());
    }
  }
};

/** A key that writes a character: the keydown goes to the handleKeyDown props, and what none of them takes is typed. */
export const typeKey = (editor: Editor, key: string) => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  if (editor.view.dom.dispatchEvent(event)) typeText(editor, key);
};

const DELETING = { Backspace: 8, Delete: 46, d: 68, h: 72 };

/** A key that takes away, held with others or alone. False once the editor has dealt with it, true where the browser may. */
export const press = ({ view }: Editor, key: keyof typeof DELETING, held: KeyboardEventInit = {}) =>
  view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { key, keyCode: DELETING[key], bubbles: true, cancelable: true, ...held })
  );

/** Takes the bars out of the text: the caret goes where the only one was, or a selection between the two. */
export const selectBars = (editor: Editor) => {
  const { doc, tr } = editor.state;
  const at: number[] = [];
  doc.descendants((node, pos) => {
    for (const { index } of node.text?.matchAll(/\|/g) ?? []) at.push(pos + index - at.length);
  });
  for (const pos of at) tr.delete(pos, pos + 1);
  editor.view.dispatch(tr.setMeta("addToHistory", false));
  editor.commands.setTextSelection({ from: at[0]!, to: at.at(-1)! });
};

/** The rows of the tables, by the text of their cells: a header has a #, an empty cell is _, and a missing one is not there. */
export const tableRows = (editor: Editor) => {
  const { body } = new DOMParser().parseFromString(editor.getHTML(), "text/html");
  return [...body.querySelectorAll("tr")].map((row) =>
    [...row.children].map((cell) => (cell.localName === "th" ? "#" : "") + (cell.textContent || "_")).join(" ")
  );
};

/** A paste, or a copy's clipboard put back, whose data is one text of the given type. Says whether the editor did it. */
export const pasteText = (editor: Editor, text: string, type = "text/plain") => {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: { files: [], getData: (asked: string) => (asked === type ? text : "") },
  });
  editor.view.dom.dispatchEvent(event);
  return event.defaultPrevented;
};

export const createEditor = async ({
  editable = true,
  content = "",
  disabledExtensions = [],
  attributes,
  images,
}: {
  editable?: boolean;
  content?: string;
  disabledExtensions?: TExtensions[];
  attributes?: EditorProps["attributes"];
  images?: EditorImages;
} = {}) => {
  const element = document.createElement("div");
  document.body.append(element);
  const editor = new Editor({
    element,
    editable,
    enablePasteRules: [CORE_EXTENSIONS.CUSTOM_LINK, CORE_EXTENSIONS.EMOJI],
    editorProps: CoreEditorProps({ editable, editorClassName: "consumer-editor", attributes, label: "Text" }),
    extensions: [
      ...CoreEditorExtensions({
        disabledExtensions,
        editable,
        enableHistory: true,
        images,
        getEditorMetaData,
        mentionHandler,
      }),
      SideMenuExtension({ dragDropEnabled: true }),
      SlashCommands({ disabledExtensions }),
    ],
    content,
  });
  openEditors.push(editor);
  // the editor finishes setting up in its "create" event, one task later
  await new Promise((resolve) => editor.on("create", resolve));
  return editor;
};
