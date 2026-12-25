/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from "node:fs";
import { Fragment, Slice } from "@tiptap/pm/model";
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

it("lets none of them be anything at all", () => {
  for (const [name, checks] of Object.entries(ATTRIBUTE_TYPES))
    for (const [attribute, check] of Object.entries(checks))
      expect([{}, [{}], NaN].filter(check), `${name}.${attribute}`).toEqual([]);
});

// A colour as CSS writes them, one character longer than the server lets one be.
const TOO_LONG = `rgb(0.${"1".repeat(52)}, 2, 3)`;

it.each<{ of: string[]; takes: unknown[]; refuses: unknown[] }>([
  {
    of: ["tableRow.background", "tableRow.textColor", "tableCell.background", "tableCell.textColor"],
    takes: [null, "gray", "light-blue", "#abc", "rgb(1, 2, 3)"],
    refuses: ["red; float: right", "url(https://x.test/a.png)", TOO_LONG],
  },
  {
    of: ["tableHeader.background", "customColor.color", "customColor.backgroundColor"],
    takes: [null, "none", "light-blue"],
    refuses: ["red; float: right", TOO_LONG],
  },
  {
    of: ["paragraph.textAlign", "heading.textAlign"],
    takes: [null, "left", "center", "right"],
    refuses: ["justify", "left; float: right"],
  },
  {
    of: ["image.alignment", "imageComponent.alignment"],
    takes: ["left", "center", "right"],
    refuses: [null, "justify"],
  },
  { of: ["heading.level"], takes: [1, 6], refuses: [0, 7, 1.5, "2"] },
  { of: ["tableHeader.colspan", "tableCell.colspan"], takes: [1, 100], refuses: [0, 101, 1.5, "2"] },
  { of: ["tableHeader.rowspan", "tableCell.rowspan"], takes: [1, 65534], refuses: [0, 65535, 1.5, "2"] },
  { of: ["inlineTag.tag"], takes: [null, "sup", "kbd"], refuses: ["SUP", "script", "sup,kbd"] },
  { of: ["codeBlock.language"], takes: [null, "ts", "c++"], refuses: ["x fixed inset-0", "a\nb", ""] },
])("knows what $of.0 may be, and what not", ({ of, takes, refuses }) => {
  for (const path of of) {
    const [name, attribute] = path.split(".");
    const check = ATTRIBUTE_TYPES[name]![attribute]!;
    expect(takes.filter(check), path).toEqual(takes);
    expect(refuses.filter(check), path).toEqual([]);
  }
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

it("gives a mark the default for what it may not be, as a node", async () => {
  const { schema } = await createEditor();
  const colored = (color: string | null) =>
    new Slice(Fragment.from(schema.text("a", [schema.mark("customColor", { color })])), 0, 0);
  expect(withAttributeTypes(colored("red; float: right")).eq(colored(null))).toBe(true);
});

// HTML that ProseMirror wrote for the clipboard says in data-pm-slice what is around the copied text
const copied = (around: unknown[], html: string, open = "1 1") =>
  html.replace(">", ` data-pm-slice="${open} ${JSON.stringify(around).replace(/"/g, "&quot;")}">`);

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
    {
      name: "a cell that spans more than the server keeps",
      html: '<table><tbody><tr><td colspan="101" rowspan="65535"><p>x</p></td></tr></tbody></table>',
      left: '<table><tbody><tr><td colspan="1" rowspan="1" colwidth="150"><p>x</p></td></tr></tbody></table>',
    },
    {
      name: "a code block, whose language is several classes",
      html: copied(["codeBlock", { language: "x fixed inset-0" }], "<span>x</span>", "0 0"),
      left: "<pre><code>x</code></pre>",
      kept: { language: null },
    },
  ])("gets the default for $name", async ({ html, left, kept }) => {
    const editor = await createEditor({ content: "<p></p>" });
    pasteText(editor, html, "text/html");
    expect(bare(editor.getHTML()).replace(/ style="[^"]*"/g, "")).toBe(left);
    if (kept) expect(editor.state.doc.firstChild!.attrs).toMatchObject(kept);
  });

  it.each([
    {
      name: "a color",
      html: copied(
        ["table", null, "tableRow", { background: "red; position: fixed", textColor: "white" }],
        "<table><tbody><tr><td><p>x</p></td></tr></tbody></table>",
        "0 0 -3"
      ),
      element: "tr",
      kept: "tableRow",
      attrs: { background: null, textColor: "white" },
    },
    {
      name: "an alignment",
      html: copied(["heading", { level: 2, textAlign: "left; position: fixed" }], "<span>x</span>", "0 0"),
      element: "h2",
      kept: "heading",
      attrs: { level: 2, textAlign: null },
    },
  ])("brings nothing into a style with $name", async ({ html, element, kept, attrs }) => {
    const editor = await createEditor({ content: "<p></p>" });
    pasteText(editor, html, "text/html");
    expect(editor.view.dom.querySelector<HTMLElement>(element)!.style.position).toBe("");
    editor.state.doc.descendants((node) => {
      if (node.type.name === kept) expect(node.attrs).toEqual(attrs);
    });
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
