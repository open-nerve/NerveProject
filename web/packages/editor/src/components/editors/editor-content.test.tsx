/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { act, StrictMode, Suspense, use } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createEditor, destroyEditors, typeText } from "../../editor-test-fixture";
import { EditorContentWrapper } from "./editor-content";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let editor: Editor;
let root: Root;

const render = (content: ReactNode) => act(async () => root.render(content));
const select = (node: Node) => window.getSelection()!.collapse(node.firstChild, 1);

beforeEach(async () => {
  editor = await createEditor({ content: "<p>one</p><p>two</p>" });
  root = createRoot(document.body.appendChild(document.createElement("div")));
});

afterEach(async () => {
  await act(async () => root.unmount());
  destroyEditors();
  document.body.replaceChildren();
});

it("takes the browser's selection out of a text that is drawn once more on its way out", async () => {
  await render(<EditorContentWrapper editor={editor} id="text" />);
  select(editor.view.dom.querySelector("p")!);
  const selections: number[] = [];
  const setProps = editor.view.setProps.bind(editor.view);
  editor.view.setProps = (props) => {
    selections.push(window.getSelection()!.rangeCount);
    setProps(props);
  };
  await render(null);
  expect(selections[0]).toBe(0);
});

it("leaves a selection somewhere else alone", async () => {
  await render(<EditorContentWrapper editor={editor} id="text" />);
  const other = document.body.appendChild(document.createElement("p"));
  other.textContent = "other";
  select(other);
  await render(null);
  expect(window.getSelection()!.anchorNode).toBe(other.firstChild);
});

it("goes on with a text that was only hidden for a while", async () => {
  let load!: () => void;
  const loading = new Promise<void>((resolve) => (load = resolve));
  const Rest = ({ waits }: { waits: boolean }) => {
    if (waits) use(loading);
    return null;
  };
  const page = (waits: boolean) => (
    <StrictMode>
      <Suspense fallback="loading">
        <Rest waits={waits} />
        <EditorContentWrapper editor={editor} id="text" />
      </Suspense>
    </StrictMode>
  );
  await render(page(false));
  editor.commands.setTextSelection(3);
  select(editor.view.dom.querySelector("p")!);
  await render(page(true));
  expect(document.body.textContent).toContain("loading");
  await act(async () => load());
  expect(document.body.textContent).not.toContain("loading");
  await act(async () => typeText(editor, "!"));
  expect(document.querySelector("#text p")!.textContent).toBe("on!e");
});
