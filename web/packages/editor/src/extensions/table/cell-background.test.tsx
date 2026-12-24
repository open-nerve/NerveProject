/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Editor } from "@tiptap/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EditorContentWrapper } from "@/components/editors/editor-content";
import { COLORS_LIST } from "@/constants/common";
import { createEditor, destroyEditors } from "../../editor-test-fixture";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;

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
  await act(async () => root?.unmount());
  destroyEditors();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const TABLE =
  "<table><tbody><tr><th><p>Head</p></th><th><p>Head 2</p></th></tr><tr><td><p>Cell</p></td><td><p>Cell 2</p></td></tr></tbody></table>";

// Opens the menu on the handle of the row or column that holds the text, and picks a background from it.
const pick = async (editor: Editor, kind: "row" | "column", text: string, color: string) => {
  let position = 0;
  editor.state.doc.descendants((node, pos) => {
    if (node.isText && node.text === text) position = pos;
  });
  await act(async () => editor.commands.setTextSelection(position));
  const cell = [...editor.view.dom.querySelectorAll<HTMLTableCellElement>("th,td")].find((candidate) =>
    [...candidate.querySelectorAll("p")].some((paragraph) => paragraph.textContent === text)
  )!;
  const row = cell.closest("tr")!;
  const holder = kind === "row" ? row : row.closest("table")!.rows[0].cells[cell.cellIndex];
  const handle = holder.querySelector<HTMLButtonElement>(`button[aria-label="Table ${kind} options"]`);
  expect(handle, `${kind} handle`).not.toBeNull();
  await act(async () => handle!.click());
  const choice = await vi.waitFor(() => {
    const button = document.querySelector<HTMLButtonElement>(`[role="dialog"] button[aria-label="${color}"]`);
    expect(button).not.toBeNull();
    return button!;
  });
  await act(async () => choice.click());
};

const mount = async (content: string) => {
  const editor = await createEditor({ content });
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<EditorContentWrapper editor={editor} id="cell-background" />));
  return editor;
};

const cells = (html: string) =>
  Array.from(new DOMParser().parseFromString(html, "text/html").querySelectorAll<HTMLElement>("th,td"), (cell) => ({
    tag: cell.localName,
    background: cell.getAttribute("background"),
    style: cell.getAttribute("style"),
  }));

// What the server keeps of a colour attribute and of a colour declaration (colorPattern in the issue module's content
// policy, and the two palette keys Clean adds to it).
const SERVER_COLOR =
  /^(#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|[a-z]+|rgba?\([0-9.,% /]+\)|hsla?\([0-9.,% /]+\)|light-blue|dark-blue)$/i;

// Gray is a colour of CSS too: as the cell's own style it would pass the server, in a shade that ignores the theme.
it.each([
  { kind: "row" as const, label: "Light blue", key: "light-blue" },
  { kind: "column" as const, label: "Light blue", key: "light-blue" },
  { kind: "row" as const, label: "Gray", key: "gray" },
])("stores $label, picked for a $kind, as a key the server keeps", async ({ kind, label, key }) => {
  const editor = await mount(TABLE);
  await pick(editor, kind, "Cell", label);
  const saved = editor.getHTML();
  const colored = { background: key, style: "" };
  expect(cells(saved)).toEqual(
    kind === "row"
      ? [
          { tag: "th", background: "none", style: "" },
          { tag: "th", background: "none", style: "" },
          { tag: "td", ...colored },
          { tag: "td", ...colored },
        ]
      : [
          { tag: "th", ...colored },
          { tag: "th", background: "none", style: "" },
          { tag: "td", ...colored },
          { tag: "td", background: null, style: "" },
        ]
  );
  for (const { background } of cells(saved)) if (background) expect(background).toMatch(SERVER_COLOR);
  const reopened = await createEditor({ content: saved });
  expect(reopened.getHTML()).toBe(saved);
});

it("colours a header row and clears it again", async () => {
  const editor = await mount(TABLE);
  await pick(editor, "row", "Head", "Peach");
  expect(cells(editor.getHTML()).map((cell) => cell.background)).toEqual(["peach", "peach", null, null]);
  await pick(editor, "row", "Head", "No background color");
  expect(cells(editor.getHTML()).map((cell) => cell.background)).toEqual([null, null, null, null]);
});

it("keeps rendering a background that is a colour of its own as the cell's style", async () => {
  const html = TABLE.replace("<th>", '<th background="#eeeeee">').replace(
    "<td>",
    '<td background="rgb(1, 2, 3)" textcolor="#111111">'
  );
  const editor = await createEditor({ content: html });
  expect(cells(editor.getHTML())).toEqual([
    { tag: "th", background: "#eeeeee", style: "background-color: rgb(238, 238, 238);" },
    { tag: "th", background: "none", style: "" },
    { tag: "td", background: "rgb(1, 2, 3)", style: "background-color: rgb(1, 2, 3); color: rgb(17, 17, 17);" },
    { tag: "td", background: null, style: "" },
  ]);
});

it("has a style for every colour of the palette, and keeps a row's background from being fetched as an image", () => {
  const css = readFileSync("src/styles/table.css", "utf8").replace(/\s+/g, " ");
  expect(css).toMatch(/ tr \{[^{}]*background-image: none;/);
  for (const { key, backgroundColor } of COLORS_LIST)
    expect(css, key).toContain(`&[background="${key}"] { background-color: ${backgroundColor}; }`);
});
