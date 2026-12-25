/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { EditorContentWrapper } from "@/components/editors/editor-content";
import { EditorBubbleMenu } from "@/components/menus/bubble-menu/root";
import { createEditor, destroyEditors } from "./editor-test-fixture";

// ProseMirror asks for the browser once, when it is loaded. On Android it takes a new block in the page for Enter.
vi.hoisted(() =>
  Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (Linux; Android 14)" })
);

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

it("changes nothing in a document with a table when the page is left", async () => {
  const editor = await createEditor({
    content: "<p>Before</p><table><tbody><tr><td><p>Cell</p></td></tr></tbody></table>",
  });
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () =>
    root.render(
      <div>
        <EditorContentWrapper editor={editor} id="left" />
        <EditorBubbleMenu editor={editor} />
      </div>
    )
  );
  // What is put into a table that is drawn anew would be read again, without end.
  const changed = vi.fn(() => editor.destroy());
  editor.on("update", changed);
  await act(async () => root.unmount());
  await act(async () => new Promise((resolve) => setTimeout(resolve)));
  expect(changed).not.toHaveBeenCalled();
});
