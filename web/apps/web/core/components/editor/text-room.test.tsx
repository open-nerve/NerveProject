// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it } from "vitest";
import { draw, host } from "@/lib/fake-dom";
import { TextRoom } from "./text-room";

// That what is under it does not move as the editor comes is the browser's to say (I2's story of the editor's loading).
type Drawn = [tag: string, content: string | Drawn[]];
/** The elements in element, each with its text or, of one that holds others, those. */
const drawnIn = (element: Element): Drawn[] =>
  [...element.children].map((child) => [
    child.localName,
    child.children.length ? drawnIn(child) : (child.textContent ?? ""),
  ]);
const drawn = () => drawnIn(host.querySelector(".ProseMirror")!);

it.each<{ of: string; html: string | undefined; is: Drawn[] }>([
  { of: "no text", html: undefined, is: [["p", "\u00a0"]] },
  { of: "an empty text", html: "<p></p>", is: [["p", "\u00a0"]] },
  { of: "words in no block", html: "just <b>words</b>", is: [["p", "just words"]] },
  {
    of: "a text of many blocks, each once and in its place",
    html:
      "<h2>Heading</h2><p>It&#39;s <strong>here</strong></p><ol><li><p>one</p></li></ol>" +
      "<pre><code>a\nb</code></pre><blockquote><p>said</p></blockquote>",
    is: [
      ["h2", "Heading"],
      ["p", "It's here"],
      ["ol", [["li", [["p", "one"]]]]],
      ["div", [["pre", [["code", "a\nb"]]]]],
      ["blockquote", [["p", "said"]]],
    ],
  },
  {
    of: "words beside a block, which the editor puts in a paragraph",
    html: "<ul><li>one <b>and</b><ul><li>two</li></ul>\n</li></ul>",
    is: [
      [
        "ul",
        [
          [
            "li",
            [
              ["p", "one and"],
              ["ul", [["li", [["p", "two"]]]]],
            ],
          ],
        ],
      ],
    ],
  },
  {
    of: "lines broken in a paragraph",
    html: "<p>one<br><b>two<br>three</b></p>",
    is: [
      [
        "p",
        [
          ["br", ""],
          ["br", ""],
        ],
      ],
    ],
  },
  {
    of: "a rule, a callout and tasks, as the editor or another program writes them",
    html:
      '<hr><div data-type="horizontalRule"><div></div></div><div data-block-type="callout-component"><p>note</p></div>' +
      '<ul data-type="taskList"><li data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>a</p></div></li>' +
      '<li data-type="taskItem"><p>b</p></li></ul>',
    is: [
      ["div", [["div", ""]]],
      ["div", [["div", ""]]],
      ["div", [["p", "note"]]],
      [
        "ul",
        [
          ["li", [["div", [["p", "a"]]]]],
          ["li", [["div", [["p", "b"]]]]],
        ],
      ],
    ],
  },
])("keeps the room of $of, unseen and unread", async ({ html, is }) => {
  await draw(<TextRoom html={html} />);
  expect(drawn()).toEqual(is);
  const room = host.firstElementChild!;
  expect([room.getAttribute("aria-hidden"), room.classList.contains("invisible")]).toEqual(["true", true]);
});

it("keeps a table's room by its cells, beside one another in its rows, in columns as wide as they are stored", async () => {
  await draw(
    <TextRoom
      html={
        '<table><tbody><tr><th colwidth="150"><p>Name</p></th><th colspan="2" colwidth="80,90"><p>State</p></th></tr>' +
        '<tr><td rowspan="2"><p>a</p><p>b</p></td><td><p>c</p></td><td></td></tr></tbody></table>'
      }
    />
  );
  const table = host.querySelector("table")!;
  expect(drawnIn(table.tBodies[0]!)).toEqual([
    [
      "tr",
      [
        ["th", [["p", "Name"]]],
        ["th", [["p", "State"]]],
      ],
    ],
    [
      "tr",
      [
        [
          "td",
          [
            ["p", "a"],
            ["p", "b"],
          ],
        ],
        ["td", [["p", "c"]]],
        ["td", [["p", "\u00a0"]]],
      ],
    ],
  ]);
  expect([table.rows[0]!.cells[1]!.colSpan, table.rows[1]!.cells[0]!.rowSpan]).toEqual([2, 2]);
  const columns = [...table.querySelectorAll("col")].map(({ style }) => style.width);
  expect([columns, table.style.width]).toEqual([["150px", "80px", "90px"], "320px"]);
});

it.each([
  { of: "says none", cells: "<td><p>a</p></td><td>b</td>", widths: ["150px", "150px"], width: "300px", least: "" },
  {
    of: "says none, over two columns",
    cells: '<td colspan="2">a</td><td>b</td>',
    widths: ["150px", "", "150px"],
    width: "",
    least: "400px",
  },
  {
    of: "says it has none",
    cells: '<td colwidth="0">a</td><td colwidth="90">b</td>',
    widths: ["", "90px"],
    width: "",
    least: "190px",
  },
])("makes the column of a cell that $of as wide as the editor does", async ({ cells, widths, width, least }) => {
  await draw(<TextRoom html={`<table><tbody><tr>${cells}</tr></tbody></table>`} />);
  const table = host.querySelector("table")!;
  expect([...table.querySelectorAll("col")].map(({ style }) => style.width)).toEqual(widths);
  expect([table.style.width, table.style.minWidth]).toEqual([width, least]);
});

it("runs and loads nothing of the text", async () => {
  const html = '<p>text<img src="/x.png" onerror="window.ran = true"></p><script>window.ran = true</script>';
  await draw(<TextRoom html={html} />);
  expect(drawn()).toEqual([["p", "text"]]);
  expect(host.querySelector("img, script")).toBeNull();
  expect("ran" in window).toBe(false);
});
