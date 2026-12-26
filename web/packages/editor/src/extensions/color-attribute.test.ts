/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, expect, it } from "vitest";
import { bare, createEditor, destroyEditors, pasteText } from "../editor-test-fixture";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

/** A text and a table that ask for this colour wherever one can be asked for. */
const colored = (color: string) =>
  `<p><span data-text-color="${color}">a</span> <span data-background-color="${color}">b</span></p>` +
  `<table><tbody><tr background="${color}" textcolor="${color}"><th background="${color}"><p>c</p></th>` +
  `<td background="${color}" textcolor="${color}"><p>d</p></td></tr></tbody></table>`;

const paste = async (html: string) => {
  const editor = await createEditor();
  pasteText(editor, html, "text/html");
  return editor;
};

const HOW = { opened: (content: string) => createEditor({ content }), pasted: paste };

const read = async (how: keyof typeof HOW, html: string) => {
  const body = new DOMParser().parseFromString((await HOW[how](html)).getHTML(), "text/html").body;
  return ["data-text-color", "data-background-color", "background", "textcolor"].map((name) =>
    Array.from(body.querySelectorAll(`[${name}]`), (element) => element.getAttribute(name))
  );
};

const ways = Object.keys(HOW) as (keyof typeof HOW)[];

// A colour as CSS writes them, one character longer than the server lets one be.
const TOO_LONG = `rgb(0.${"1".repeat(52)}, 2, 3)`;

// colors in the issue module's content adapter, and the two keys of the palette that it does not match
it.each(
  ways.flatMap((how) =>
    ["#abc", "#aabbcc80", "red", " red ", "rgb(1, 2, 3)", "hsla(120, 50%, 50%, 0.5)", "gray", "light-blue"].map(
      (color) => ({ how, color })
    )
  )
)("keeps a colour that the server keeps: $color, $how", async ({ how, color }) => {
  const kept = color.trim();
  expect(await read(how, colored(color))).toEqual([[kept], [kept], [kept, kept, kept], [kept, kept]]);
});

it.each(
  ways.flatMap((how) =>
    ["", "#ab", "red; float: right", "var(--color)", "url(https://x.test/a.png)", "a.png", "rgb(1, 2, 3", TOO_LONG].map(
      (color) => ({ how, color })
    )
  )
)("reads anything else as no colour: $color, $how", async ({ how, color }) => {
  const plain = colored("").replace(/ [\w-]+=""/g, "");
  expect(bare((await HOW[how](colored(color))).getHTML())).toBe(bare((await HOW[how](plain)).getHTML()));
});
