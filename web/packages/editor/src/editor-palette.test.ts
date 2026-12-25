/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { COLORS_LIST } from "@/constants/common";

afterEach(() => {
  document.head.replaceChildren();
  delete document.documentElement.dataset.theme;
});

const palette = (theme?: string) => {
  if (theme) document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  const style = getComputedStyle(document.documentElement);
  return COLORS_LIST.map(({ key }) => style.getPropertyValue(`--editor-colors-${key}-background`));
};

it("has background colors for a page without a theme, the light ones, and others for the dark themes", () => {
  const style = document.createElement("style");
  style.textContent = readFileSync("src/styles/variables.css", "utf8");
  document.head.append(style);
  const light = palette("light");
  const dark = palette("dark");
  expect(new Set([...light, ...dark, ""]).size).toBe(2 * COLORS_LIST.length + 1);
  expect(palette("light-contrast")).toEqual(light);
  expect(palette("dark-contrast")).toEqual(dark);
  expect(palette()).toEqual(light);
});
