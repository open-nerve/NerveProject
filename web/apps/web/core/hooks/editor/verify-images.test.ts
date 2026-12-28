// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it } from "vitest";
import { hasUnfinishedImage } from "./verify-images";

const FILE = "33333333-3333-4333-8333-333333333333";
/** Images by their ids: "a" has no file, "a!" has one, "" has neither a file nor an id. */
const body = (...images: string[]) =>
  `<p>x</p>${images
    .map((name) => {
      const id = name.replace("!", "");
      return `<image-component${id && ` id="${id}"`}${name.endsWith("!") ? ` src="${FILE}"` : ""}></image-component>`;
    })
    .join("")}`;

it.each<{ what: string; stored: string[]; input: string[]; unfinished: boolean }>([
  { what: "no image", stored: [], input: [], unfinished: false },
  { what: "one with its file", stored: [], input: ["a!"], unfinished: false },
  { what: "one put in", stored: [], input: ["a"], unfinished: true },
  { what: "the stored one", stored: ["a"], input: ["a"], unfinished: false },
  { what: "the stored one and one put in", stored: ["a"], input: ["a", "b"], unfinished: true },
  { what: "one put in for the stored one", stored: ["a"], input: ["b"], unfinished: true },
  { what: "one whose file the user has taken away", stored: ["a!"], input: ["a"], unfinished: true },
  { what: "the stored ones, which the editor gave an id", stored: ["", ""], input: ["a", "b"], unfinished: false },
  { what: "those, and one put in", stored: ["", "a"], input: ["a", "b", "c"], unfinished: true },
])("an input with $what is unfinished: $unfinished", ({ stored, input, unfinished }) => {
  expect(hasUnfinishedImage(body(...input), body(...stored))).toBe(unfinished);
});
