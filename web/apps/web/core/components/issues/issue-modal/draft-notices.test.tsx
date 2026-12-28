// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What a draft's form says of a change made elsewhere, in the words of each language: which fields, and that no other is
// touched by the answer.
import { act } from "react";
import { expect, it, vi } from "vitest";
import { setLanguage } from "@nerve/i18n";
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
