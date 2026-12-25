/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Editor } from "@tiptap/core";
import { afterEach, expect, it, vi } from "vitest";
import { getEditorMetaData } from "../editor-test-fixture";
import { CoreEditorExtensions } from "./extensions";

const mentionHandler = { getMentionedEntityDetails: () => undefined, renderComponent: () => null };
const placeholder = vi.fn(
  (isFocused: boolean, isEmpty: boolean) =>
    `${isFocused ? "focused" : "not focused"}, ${isEmpty ? "empty" : "not empty"}`
);
let editor: Editor;

const open = async (content: string) => {
  const extensions = CoreEditorExtensions({
    disabledExtensions: [],
    editable: true,
    enableHistory: true,
    getEditorMetaData,
    mentionHandler,
    placeholder: { current: placeholder },
    showPlaceholderOnEmpty: false,
  });
  editor = new Editor({ element: document.body.appendChild(document.createElement("div")), extensions, content });
  await new Promise((resolve) => editor.on("create", resolve));
  editor.commands.setTextSelection(editor.state.doc.content.size - 1);
};
const shown = () => editor.view.dom.querySelector("[data-placeholder]")?.getAttribute("data-placeholder");

afterEach(() => {
  editor.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it.each([
  { content: "", tells: "empty" },
  { content: "<p></p>", tells: "empty" },
  { content: "<p>a</p><p></p>", tells: "not empty" },
  { content: '<img src="https://pictures.example/1.png"><p></p>', tells: "not empty" },
  { content: "<p></p><p></p>", tells: "not empty" },
  { content: '<p style="text-align: center"></p>', tells: "not empty" },
])("tells the host's placeholder that $content is $tells", async ({ content, tells }) => {
  await open(content);
  expect(shown()).toBe(`not focused, ${tells}`);
});

it("writes nothing out to tell it", async () => {
  await open("<p>a</p><p></p><p></p>");
  const written = vi.spyOn(editor, "getHTML");
  placeholder.mockClear();
  editor.commands.setTextSelection(editor.state.doc.content.size - 3);
  expect(placeholder).toHaveBeenCalled();
  expect(written).not.toHaveBeenCalled();
});
