/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, expect, it, vi } from "vitest";
import { createEditor, destroyEditors } from "../../../editor-test-fixture";

afterEach(() => {
  vi.restoreAllMocks();
  destroyEditors();
  document.body.replaceChildren();
});

const IMAGE = '<image-component id="i" src="asset-1"></image-component>';
const NESTED = "<table><tbody><tr><td><p>in</p></td></tr></tbody></table>";
const TABLE =
  '<table><tbody><tr><td><p>a</p></td><td rowspan="2"><p>b1</p><p>b2</p></td></tr>' +
  `<tr><td><p>c</p></td></tr><tr><td><p>d</p></td><td>${IMAGE}</td></tr>` +
  `<tr><td><p>e</p></td><td><p>f</p>${NESTED}</td></tr></tbody></table>`;

/** Lays the cells of the outer table out, each 100 wide and 20 high for each row that it is in, from 100 and 100 on. */
const layOut = () =>
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const { cellIndex, rowSpan, parentElement } = this as HTMLTableCellElement;
    return new DOMRect(
      100 + cellIndex * 100,
      100 + (parentElement as HTMLTableRowElement).rowIndex * 20,
      100,
      rowSpan * 20
    );
  });

/** Clicks in the frame of the first table, and answers where the caret went: the text before it in its paragraph. */
const click = async (x: number, y: number, on = ".table-wrapper", editable = true) => {
  const editor = await createEditor({ content: `<p>above</p>${TABLE}<p>below</p>`, editable });
  editor.commands.setTextSelection(1);
  layOut();
  const event = new MouseEvent("click", { clientX: x, clientY: y });
  Object.defineProperty(event, "target", { value: editor.view.dom.querySelector(on) });
  const isTaken = !!editor.view.someProp("handleClick", (handle) => handle(editor.view, 1, event));
  const { $head, empty } = editor.state.selection;
  expect([empty, $head.parent.isTextblock]).toEqual([true, true]);
  return isTaken
    ? `${$head.parent.textContent.slice(0, $head.parentOffset)}|${$head.parent.textContent.slice($head.parentOffset)}`
    : null;
};

it.each([
  { where: "right of the first row", x: 400, y: 110, to: "b2|" },
  { where: "right of a row that a merged cell goes on in", x: 400, y: 130, to: "b2|" },
  { where: "left of the second row", x: 90, y: 130, to: "|c" },
  { where: "right of a row that ends with a table", x: 400, y: 170, to: "in|" },
])("a click $where goes into that row", async ({ x, y, to }) => {
  expect(await click(x, y)).toBe(to);
});

it.each<{ what: string; x: number; y: number; on?: string; editable?: boolean }>([
  { what: "beside an image, which would be selected", x: 400, y: 150 },
  { what: "below the table, where the button for a row is", x: 150, y: 190 },
  { what: "above it", x: 150, y: 95 },
  { what: "in a cell", x: 150, y: 110, on: "td" },
  { what: "beside a table that is only read", x: 400, y: 110, editable: false },
])("a click $what is left to the browser", async ({ x, y, on, editable }) => {
  expect(await click(x, y, on, editable)).toBeNull();
});
