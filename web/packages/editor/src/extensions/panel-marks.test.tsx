/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { EditorContent } from "@tiptap/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Popover } from "@nerve/propel/popover";
import { createEditor, destroyEditors } from "../editor-test-fixture";
import { fakeEditorImages } from "../fake-editor-images";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const roots: Root[] = [];
const CALLOUT = `<div data-block-type="callout-component" data-logo-in-use="emoji" data-emoji-unicode="128161"><p>Tip</p></div>`;
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});
afterEach(async () => {
  await act(async () => {
    for (const root of roots.splice(0)) root.unmount();
  });
  destroyEditors();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

/** The editor of the blocks, in a page with a panel of its own beside it. */
async function mount(content: string) {
  const editor = await createEditor({ content, images: fakeEditorImages().images });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () =>
    root.render(
      <>
        <EditorContent editor={editor} />
        <Popover>
          <Popover.Button>Beside</Popover.Button>
          <Popover.Panel>Panel</Popover.Panel>
        </Popover>
      </>
    )
  );
  return editor;
}
const button = (name: string) =>
  [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name)!;
/** Presses it, and lets the page's observers have what came of it. */
const press = (name: string) =>
  act(async () => {
    button(name).click();
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

it("keeps the panel of a block open, with blocks before and after it", async () => {
  await mount(`<p>Before</p>${CALLOUT}<p>After</p>`);
  const icon = button("Callout icon");
  await press("Callout icon");
  expect(button("Callout icon") === icon, "the callout is drawn as it was").toBe(true);
  expect(icon.getAttribute("aria-expanded")).toBe("true");
  expect(document.querySelectorAll('[role="tab"]')).toHaveLength(2);
});

it("redraws no block as a panel opens beside an editor with an image not chosen yet", async () => {
  const editor = await mount(`<p>Before</p>${CALLOUT}<image-component></image-component><p>After</p>`);
  const icon = button("Callout icon");
  await press("Beside");
  expect(button("Callout icon") === icon, "the callout is drawn as it was").toBe(true);
  // the panel has marked the blocks, which is what the editor passes over
  expect(editor.view.dom.querySelectorAll("p[data-base-ui-inert]").length).toBeGreaterThan(0);
});

it.each(["data-base-ui-inert", "data-floating-ui-inert", "aria-hidden", "inert"])(
  "redraws no block between two that are marked %s",
  async (mark) => {
    const editor = await mount(`<p>Before</p>${CALLOUT}<p>After</p>`);
    const icon = button("Callout icon");
    const [before, after] = ["Before", "After"].map(
      (text) => [...editor.view.dom.querySelectorAll("p")].find((p) => p.textContent === text)!
    );
    await act(async () => {
      before.setAttribute(mark, "");
      after.setAttribute(mark, "");
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(button("Callout icon") === icon, "the callout is drawn as it was").toBe(true);
    expect([before.isConnected, after.isConnected]).toEqual([true, true]);
  }
);

it("still draws again what else is changed in the editor from outside", async () => {
  const editor = await mount("<p>Before</p><p>After</p>");
  const paragraph = editor.view.dom.querySelector("p")!;
  await act(async () => {
    paragraph.setAttribute("title", "a browser's extension");
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  expect(editor.view.dom.querySelector("[title]")).toBeNull();
  expect(editor.getText()).toContain("Before");
});
