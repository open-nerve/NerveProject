/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The page's whole style sheet, as Tailwind makes it. Whatever comes or goes in the page, a menu, a row, a dialog, the
// browser works out the style again of all that a rule might then concern. A rule that says no more of whom it is for
// than "the element after a heading", or "whatever is in the last child", may concern everything beside it: closing a
// menu, which hangs on the body, then takes the time of the whole page.
import { expect, it } from "vitest";
import styles from "./globals.css?inline";

/** An element is for these whatever it is, by its place among the others alone. */
const ANY = [
  // the one after an element told by its tag or by nothing: h2 + *, .list > * + *
  /(?<![\w\])&-]\s*)(?:[a-z][a-z0-9]*|\*)?\s*[+~]\s*\*/i,
  // all that is in the first, the last, the only or an empty one: :last-child *
  /:(?:first-child|last-child|only-child|first-of-type|last-of-type|only-of-type|nth-[\w-]+\([^)]*\)|empty)\)*\s+\*/,
];

it("has no rule for whatever stands beside another, whose coming and going would restyle all of the page", () => {
  // comments, and what Tailwind escapes in the names of its classes, are no part of a selector's meaning
  const plain = styles.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\\./g, "x");
  const selectors = [...plain.matchAll(/[^{};]+(?=\{)/g)].map(([selector]) => selector.trim());
  expect(selectors.length).toBeGreaterThan(1000);
  expect(selectors.filter((selector) => ANY.some((any) => any.test(selector)))).toEqual([]);
});

it("has the pace at which a toast comes in and goes", () => {
  expect(styles).toMatch(/--tw-ease: cubic-bezier\(0?\.22,\s?1,\s?0?\.36,\s?1\)/);
});
