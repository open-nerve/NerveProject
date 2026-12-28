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
      "<h2>Heading</h2><p>It&#39;s <strong>here</strong></p><ul><li><p>one</p><ol><li><p>two</p></li></ol></li><li>three</li></ul>" +
      '<pre><code>a\nb</code></pre><blockquote><p>said</p></blockquote><div data-callout="1"><p>note</p></div>',
    is: [
      ["h2", "Heading"],
      ["p", "It's here"],
      [
        "ul",
        [
          [
            "li",
            [
              ["p", "one"],
              ["ol", [["li", [["p", "two"]]]]],
            ],
          ],
          ["li", "three"],
        ],
      ],
      ["div", [["pre", "a\nb"]]],
      ["blockquote", [["p", "said"]]],
      ["div", [["p", "note"]]],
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
        ["td", "\u00a0"],
      ],
    ],
  ]);
  expect([table.rows[0]!.cells[1]!.colSpan, table.rows[1]!.cells[0]!.rowSpan]).toEqual([2, 2]);
  const columns = [...table.querySelectorAll("col")].map(({ style }) => style.width);
  expect([columns, table.style.width]).toEqual([["150px", "80px", "90px"], "320px"]);
});

it("gives a table whose columns have no width all of the text's", async () => {
  await draw(<TextRoom html="<table><tbody><tr><td><p>a</p></td><td>b</td></tr></tbody></table>" />);
  expect(host.querySelector("table")!.style.width).toBe("");
});

it("runs and loads nothing of the text", async () => {
  const html = '<p>text<img src="/x.png" onerror="window.ran = true"></p><script>window.ran = true</script>';
  await draw(<TextRoom html={html} />);
  expect(drawn()).toEqual([["p", "text"]]);
  expect(host.querySelector("img, script")).toBeNull();
  expect("ran" in window).toBe(false);
});
