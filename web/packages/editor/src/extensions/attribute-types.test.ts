/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from "node:fs";
import { Slice } from "@tiptap/pm/model";
import { afterEach, describe, expect, it } from "vitest";
import { bare, createEditor, destroyEditors, pasteText } from "../editor-test-fixture";
import { ATTRIBUTE_TYPES, withAttributeTypes } from "./attribute-types";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

it("says what every attribute of every node and mark may be, which its default is", async () => {
  const { schema } = await createEditor();
  const types = { ...schema.nodes, ...schema.marks };
  const attributes = Object.entries(types).flatMap(([name, { spec }]) =>
    Object.entries(spec.attrs ?? {}).map(([attribute, { default: value }]) => ({ name, attribute, value }))
  );
  const declared = Object.entries(ATTRIBUTE_TYPES).flatMap(([name, checks]) =>
    Object.keys(checks).map((attribute) => `${name}.${attribute}`)
  );
  expect(declared.toSorted()).toEqual(attributes.map(({ name, attribute }) => `${name}.${attribute}`).toSorted());
  for (const { name, attribute, value } of attributes)
    expect(ATTRIBUTE_TYPES[name]![attribute]!(value), `${name}.${attribute}`).toBe(true);
});

const { cases } = JSON.parse(readFileSync("../../../api/testdata/issue-richtext.json", "utf8")) as {
  cases: { name: string; sanitized: string }[];
};
const SIZED =
  '<image-component src="asset-1" id="i" width="400px" height="300px" aspectratio="1.3333" alignment="center" status="uploaded"></image-component>' +
  '<image-component src="asset-1" width="400" aspectratio="1"></image-component>' +
  '<table><tbody><tr><th colspan="2" rowspan="1" colwidth="200,120" background="none"><p>a</p></th></tr></tbody></table>' +
  '<ol start="0" type="a"><li><p>a</p></li></ol><ol start="-2"><li><p>b</p></li></ol>';

it.each([...cases, { name: "sizes and numbers", sanitized: SIZED }])(
  "leaves alone what the editor reads itself: $name",
  async ({ sanitized }) => {
    const { state } = await createEditor({ content: sanitized });
    const all = new Slice(state.doc.content, 0, 0);
    expect(withAttributeTypes(all).toJSON()).toEqual(all.toJSON());
  }
);

// HTML that ProseMirror wrote for the clipboard says in data-pm-slice what is around the copied text
const copied = (around: unknown[], html: string) =>
  html.replace(">", ` data-pm-slice="1 1 ${JSON.stringify(around).replace(/"/g, "&quot;")}">`);

describe("pasted content that another editor or page has other values in", () => {
  it.each([
    {
      name: "a task",
      html: copied(["taskList", null, "taskItem", { checked: "false" }], "<p>x</p>"),
      left: '<ul data-type="taskList"><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>x</p></div></li></ul>',
    },
    {
      name: "a numbered list, whose tightness it has right",
      html: copied(["orderedList", { start: "third", tight: false }, "listItem", null], "<p>x</p>"),
      left: "<ol><li><p>x</p></li></ol>",
      kept: { tight: false },
    },
    {
      name: "a cell",
      html: '<table><tbody><tr><td colspan="all" rowspan="0"><p>x</p></td><td colspan="1.5"><p>y</p></td></tr></tbody></table>',
      left: '<table><tbody><tr><td colspan="1" rowspan="1" colwidth="150"><p>x</p></td><td colspan="1" rowspan="1" colwidth="150"><p>y</p></td></tr></tbody></table>',
    },
  ])("gets the default for $name", async ({ html, left, kept }) => {
    const editor = await createEditor({ content: "<p></p>" });
    pasteText(editor, html, "text/html");
    expect(bare(editor.getHTML()).replace(/ style="[^"]*"/g, "")).toBe(left);
    if (kept) expect(editor.state.doc.firstChild!.attrs).toMatchObject(kept);
  });

  it("can be pasted into the cells of a table", async () => {
    const editor = await createEditor({
      content: "<table><tbody><tr><td><p>a</p></td><td><p>b</p></td></tr></tbody></table>",
    });
    editor.commands.setTextSelection(4);
    pasteText(
      editor,
      '<table><tbody><tr><td colspan="all"><p>x</p></td><td><p>y</p></td></tr></tbody></table>',
      "text/html"
    );
    expect([...editor.view.dom.querySelectorAll("td")].map((cell) => cell.textContent)).toEqual(["x", "y"]);
  });
});
