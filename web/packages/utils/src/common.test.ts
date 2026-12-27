/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it } from "vitest";
import { cn } from "./common";

// What cn makes of the design system's own text classes, which Tailwind does not know: a size and a typography give
// way to one another, a color to a color, and neither takes the other out.
it.each([
  ["a size keeps a color beside it", ["text-13", "text-primary"], "text-13 text-primary"],
  ["a color keeps a size beside it", ["text-on-color", "text-11"], "text-on-color text-11"],
  [
    "a typography keeps a color",
    ["text-body-xs-medium", "text-danger-primary"],
    "text-body-xs-medium text-danger-primary",
  ],
  ["the later size", ["text-13 font-medium", "text-11"], "font-medium text-11"],
  ["the later typography", ["text-body-xs-medium", "text-h6-semibold"], "text-h6-semibold"],
  ["a typography over a size", ["text-13", "text-caption-md-regular"], "text-caption-md-regular"],
  ["a size over a typography", ["text-caption-md-regular", "text-13"], "text-13"],
  ["the later color", ["text-primary", "text-placeholder"], "text-placeholder"],
  ["a color of the theme over the system's", ["text-secondary", "text-[#fff]"], "text-[#fff]"],
  [
    "a color each for its state",
    ["text-secondary hover:text-primary", "text-tertiary"],
    "hover:text-primary text-tertiary",
  ],
  ["an alignment beside both", ["text-center text-13", "text-primary"], "text-center text-13 text-primary"],
  ["a truncation beside both", ["text-ellipsis text-13", "text-primary"], "text-ellipsis text-13 text-primary"],
  ["conditions", ["px-2", { "px-4": true, "py-1": false }, undefined, ["mt-1"]], "px-4 mt-1"],
])("keeps %s", (_, given, kept) => {
  expect(cn(...given)).toBe(kept);
});
