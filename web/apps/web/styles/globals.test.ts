/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The page's whole style sheet, as Tailwind makes it. Whatever comes or goes in the page, a menu, a row, a dialog, the
// browser works out the style again of all that a rule might then concern. A rule that says no more of whom it is for
// than "the element after a heading", or "whatever is in the last child", may concern everything beside it: closing a
// menu, which hangs on the body, then takes the time of the whole page.
import { expect, it } from "vitest";
import styles from "./globals.css?inline";

/**
 * How a part of a selector tells an element: 2 by a class, an id or an attribute, so that only one that has it, as it
 * comes or goes, has the browser look at the rule; 1 by its tag, but for one that half of the page has; 0 by neither.
 */
const own = (part: string) => (/[.#[]/.test(part) ? 2 : /^(?!(?:div|span)\b)[a-z]/i.test(part) ? 1 : 0);
/** The same of each list in brackets in the part, which concernsAll writes as its number: ":where(.peer)" as ":2". */
const listed = (part: string) => [...part.matchAll(/:(\d)/g)].map(([, told]) => Number(told));
/** Told by its place among those beside it. */
const BY_PLACE = /:(?:first|last|only|nth)-/;

/** Whether the rule may concern all that is beside, or in, what comes or goes. */
function concernsAll(selector: string): boolean {
  let all = false;
  /** Reads a list of selectors that holds no brackets; gives how the elements it is for are told, by the worst of it. */
  const read = (list: string) => {
    const each = list.split(",").map((one) => {
      const parts = one.trim().split(/\s*([>+~\s])\s*/);
      const told = parts.map((part) => Math.max(own(part), ...listed(part)));
      for (let at = 1; at < parts.length; at += 2) {
        const before = parts[at - 1]!;
        if (/[+~]/.test(parts[at]!)) {
          // the browser takes the worst of the brackets of the one beside, whatever class it has besides
          const beside = listed(before).length > 0 ? Math.min(...listed(before)) : own(before);
          all ||= beside < 2 && told.some((after, n) => n > at && n % 2 === 0 && after === 0);
        } else all ||= BY_PLACE.test(before) && told.at(-1) === 0; // nor does it mind the class of one told by its place
      }
      return told.at(-1)!;
    });
    return Math.min(...each);
  };
  let left = selector.replace(/"[^"]*"|'[^']*'/g, "").replace(/\[[^\]]*\]/g, "[]");
  // from the innermost brackets out
  for (let last = ""; last !== left; ) {
    last = left;
    left = left.replace(/:([\w-]+)\(([^()]*)\)/g, (_, name: string, list: string) => {
      const place = BY_PLACE.test(list) ? ":nth-" : "";
      if (!["is", "where", "not"].includes(name)) return `:${name}${place}`;
      const told = read(list);
      // whom a rule is not for says nothing of whom it is for
      if (name === "not") return (told === 2 ? ":not" : ":0") + place;
      return `:${told}${place}`;
    });
  }
  read(left);
  return all;
}

/** The selectors of a style sheet, the one of a rule within another with the other's in place of its &. */
function selectorsOf(sheet: string): string[] {
  // comments, and what Tailwind escapes in the names of its classes, are no part of a selector's meaning
  const plain = sheet.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\\./g, "x");
  const selectors: string[] = [];
  const around = [""];
  for (const [, text, mark] of plain.matchAll(/([^{};]*)([{};])/g)) {
    const outer = around.at(-1)!;
    const inner = text!.trim();
    if (mark === "}") around.pop();
    else if (mark === "{" && inner.startsWith("@")) around.push(outer);
    else if (mark === "{") {
      const within = outer === "" || inner.includes("&") ? inner : `& ${inner}`;
      around.push(within.replaceAll("&", `:is(${outer})`));
      selectors.push(around.at(-1)!);
    }
  }
  return selectors;
}

// Each as Chromium has it. On a list of 40 work items, 3379 elements, it works out 198 of them again as a menu closes:
// 1600 to 3400 with any one rule of the first list added, 300 at most with any of the second.
it("tells a rule that concerns everything beside what comes and goes from one that does not", () => {
  const everything = [
    "h2 + *",
    "h2 ~ *",
    ".list > * + *",
    ".prose :where(h2 + *):not(:where([class~='not-prose'], [class~='not-prose'] *))",
    ":is(h2, h3) + *",
    ":is(.peer, h2) + *",
    ":not(.x) + *",
    ":hover + *",
    ".peer:hover:not(:disabled) ~ *",
    ".own:is(h2 + *)",
    "h2 + :where(*)",
    "h2 + :not(.x)",
    "h2 + ::before",
    "h2 + * > p",
    "h2 + p *",
    "h2 + div",
    ":last-child *",
    ":where(:last-child) *",
    ":not(:last-child) *",
    ":last-child > *",
    ".own:is(:where(.group):last-child *)",
    ".list > .row:nth-child(3) *",
  ];
  const few = [
    ".peer + *",
    "#a + *",
    "[data-a] + *",
    "div.peer + *",
    ".own:is(:where(.peer):hover ~ *)",
    ".peer:not(.x) + *",
    ":is(.peer, #a) + *",
    "h2 + p",
    "h2 + :is(.y, .z)",
    "* + .truncate",
    ".row + .open *",
    ".prose :where(h2 + p):not(:where([class~='not-prose'], [class~='not-prose'] *))",
    ":where(.space > :not(:last-child))",
    ":last-child .truncate",
    ":last-child p",
    ".list :hover *",
  ];
  expect(everything.filter((selector) => !concernsAll(selector))).toEqual([]);
  expect(few.filter(concernsAll)).toEqual([]);
});

it("reads a rule within another with the other's selector", () => {
  const sheet = `
    @layer base { h2 { & + * { margin: 0; color: red } } }
    .peer\\:x { &:is(:where(.peer):hover ~ *) { @media (hover: hover) { color: red } } > * { color: red } }
  `;
  expect(selectorsOf(sheet)).toEqual([
    "h2",
    ":is(h2) + *",
    ".peerxx",
    ":is(.peerxx):is(:where(.peer):hover ~ *)",
    ":is(.peerxx) > *",
  ]);
  expect(selectorsOf(sheet).filter(concernsAll)).toEqual([":is(h2) + *"]);
});

it("has no rule whose element's coming and going would restyle all of the page", () => {
  const selectors = selectorsOf(styles);
  expect(selectors.length).toBeGreaterThan(1000);
  expect(selectors.filter(concernsAll)).toEqual([]);
});

it("has the pace at which a toast comes in and goes", () => {
  expect(styles).toMatch(/--tw-ease: cubic-bezier\(0?\.22,\s?1,\s?0?\.36,\s?1\)/);
});
