/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "@nerve/i18n";
// local imports
import type { TExtensions } from "@/types";
import { getSlashCommandFilteredSections } from "./command-items-list";

// The slash menu's general section offers an image right after the code block unless the editor disables images.
// The image used to be pushed in after "code" through a list of "additional options" (M1/P3 writes it in place).
const generalKeys = (disabledExtensions: TExtensions[]) =>
  getSlashCommandFilteredSections({ disabledExtensions })({ query: "" })
    .find((section) => section.key === "general")
    ?.items.map((item) => item.key);

describe("the slash command list", () => {
  it("offers an image right after the code block", () => {
    const keys = generalKeys([]) ?? [];
    expect(keys[keys.indexOf("code") + 1]).toBe("image");
  });

  it("offers no image when the editor disables images", () => {
    expect(generalKeys(["image"])).not.toContain("image");
  });
});

const found = (query: string) =>
  getSlashCommandFilteredSections({ disabledExtensions: [] })({ query }).flatMap(({ items }) =>
    items.map((item) => item.key)
  );
const colors = (kind: "text" | "background") =>
  ["default", "gray", "peach", "pink", "orange", "green", "light-blue", "dark-blue", "purple"].map(
    (color) => `${kind}-color-${color}`
  );

describe("what a query finds", () => {
  afterEach(() => setLanguage("en"));

  const ENGLISH: [string, string[]][] = [
    ["Head", ["h1", "h2", "h3", "h4", "h5", "h6"]],
    ["h1", ["h1"]],
    ["h6", ["h6"]],
    ["medium", ["h2"]],
    ["table", ["table"]],
    ["snippet", ["code"]],
    ["checkbox", ["to-do-list"]],
    ["gray", ["text-color-gray", "background-color-gray"]],
    ["bg", colors("background")],
    ["color", [...colors("text"), ...colors("background")]],
    ["zz", []],
  ];
  it.each(ENGLISH)("English %j finds it in English and in Chinese", async (query, keys) => {
    expect(found(query)).toEqual(keys);
    await setLanguage("zh-CN");
    expect(found(query)).toEqual(keys);
  });

  it.each([
    ["标题", ["h1", "h2", "h3", "h4", "h5", "h6"]],
    ["二级", ["h2"]],
    ["列表", ["numbered-list", "bulleted-list", "to-do-list"]],
    ["代码", ["code"]],
    ["标注", ["callout"]],
    ["灰", ["text-color-gray", "background-color-gray"]],
    ["颜色", [...colors("text"), ...colors("background")]],
    ["背景", colors("background")],
    ["没有这个", []],
  ])("Chinese %j finds it in Chinese, and nothing in English", async (query, keys) => {
    expect(found(query)).toEqual([]);
    await setLanguage("zh-CN");
    expect(found(query)).toEqual(keys);
  });
});
