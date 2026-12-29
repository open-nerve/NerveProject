// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What a draft's form says of a change made elsewhere, in the words of each language: which fields, and that no other is
// touched by the answer. And of the images that a copy is without.
import { act } from "react";
import { expect, it, vi } from "vitest";
import { setLanguage, translate } from "@nerve/i18n";
import { draw, host, names } from "@/lib/fake-dom";
import { DraftConflictNotice } from "./draft-notices";

vi.unmock("@nerve/i18n");

it.each([
  {
    language: "en" as const,
    says: "Changed elsewhere since you opened this draft: Title, Description, and Due date. Which should stay? Your other changes are kept either way.",
    offers: ["Keep mine", "Use the latest"],
  },
  {
    language: "zh-CN" as const,
    says: "打开这份草稿之后，别处改过：标题、描述和截止日期。要保留哪一份？你别的改动都会留着。",
    offers: ["保留我的", "用最新的"],
  },
])("names the fields changed elsewhere in $language", async ({ language, says, offers }) => {
  await act(async () => setLanguage(language));
  await draw(
    <DraftConflictNotice
      fields={["name", "description_html", "target_date"]}
      isOfCopy={false}
      keep={() => {}}
      take={() => {}}
    />
  );
  expect(host.querySelector("p")!.textContent).toBe(says);
  expect(names("button")).toEqual(offers);
});

it.each([
  {
    language: "en" as const,
    only: "Saved, but without its image: the file is no longer there, or you cannot access it.",
    one: "Saved, but without image 2 of its 3, counted from the top: the file is no longer there, or you cannot access it.",
    two: "Saved, but without images 1 and 3 of its 3, counted from the top: the files are no longer there, or you cannot access them.",
  },
  {
    language: "zh-CN" as const,
    only: "已保存，但其中的图片没有带过去：图片的文件已经不在了，或你没有访问权限。",
    one: "已保存，但第 2 张图片没有带过去（从上往下数，共 3 张）：图片的文件已经不在了，或你没有访问权限。",
    two: "已保存，但第 1和3 张图片没有带过去（从上往下数，共 3 张）：图片的文件已经不在了，或你没有访问权限。",
  },
])("says which images a copy is without in $language", async ({ language, only, one, two }) => {
  await act(async () => setLanguage(language));
  const said = (places: string, count: number, total: number) =>
    translate("content_files.copy.saved_without_images", { count, places, total });
  const list = new Intl.ListFormat(language).format(["1", "3"]);
  expect([said("1", 1, 1), said("2", 1, 3), said(list, 2, 3)]).toEqual([only, one, two]);
});
