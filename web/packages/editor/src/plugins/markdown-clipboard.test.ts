/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Editor } from "@tiptap/core";
import { afterEach, expect, it, vi } from "vitest";
import { CoreEditorExtensions } from "@/extensions/extensions";

const mention = (id: string) =>
  `<mention-component entity_identifier="${id}" entity_name="user_mention"></mention-component>`;
const mentionsIn = (html: string) => Array.from(html.matchAll(/entity_identifier="(\w+)"/g), ([, id]) => id!);
// as the app does it: it looks up the people that the HTML mentions
const getEditorMetaData = vi.fn((html: string) => ({
  file_assets: [],
  user_mentions: mentionsIn(html).map((id) => ({ id, display_name: id, url: `/profile/${id}` })),
}));

let editor: Editor;
afterEach(() => {
  editor.destroy();
  document.body.replaceChildren();
});

it("copies a part of the document as Markdown, and looks up only the people it mentions", async () => {
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: CoreEditorExtensions({
      disabledExtensions: [],
      editable: true,
      enableHistory: true,
      getEditorMetaData,
      mentionHandler: { getMentionedEntityDetails: () => undefined, renderComponent: () => null },
      showPlaceholderOnEmpty: false,
    }),
    content: `<p>ask ${mention("ada")}</p><p>tell ${mention("grace")} <strong>all</strong></p>`,
  });
  await new Promise((resolve) => editor.on("create", resolve));
  const { doc } = editor.state;
  editor.commands.setTextSelection({ from: doc.firstChild!.nodeSize + 1, to: doc.content.size - 1 });
  const copied: Record<string, string> = {};
  const event = new Event("copy", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: { clearData: () => {}, setData: (type: string, text: string) => (copied[type] = text) },
  });
  editor.view.dom.dispatchEvent(event);

  expect(copied["text/plain"]).toBe("tell [@grace](/profile/grace) **all**\n");
  expect(mentionsIn(copied["text/html"]!)).toEqual(["grace"]);
  expect(getEditorMetaData.mock.calls.map(([html]) => mentionsIn(html))).toEqual([["grace"]]);
});
