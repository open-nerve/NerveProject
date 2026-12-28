/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, expect, it, vi } from "vitest";
import { initPromise, setLanguage } from "@nerve/i18n";
import { FilterPriority } from "./priority";

// the texts are the app's own
vi.unmock("@nerve/i18n");

// The priorities of the sub-work items' filter, in the texts of both languages (the real @nerve/i18n): each has the
// name it has everywhere else, and the panel's search finds it by that name.

beforeAll(async () => {
  await initPromise;
});
/** What the section says, from its title on, in language, searched. */
async function says(language: "en" | "zh-CN", search = "") {
  await setLanguage(language);
  const section = renderToStaticMarkup(
    <FilterPriority appliedFilters={["high"]} handleUpdate={() => {}} searchQuery={search} />
  );
  return section
    .replaceAll(/<svg.*?<\/svg>/g, "")
    .split(/(?:<[^>]*>)+/)
    .filter(Boolean);
}

it.each([
  ["en", "Priority (1)", ["Urgent", "High", "Medium", "Low", "None"], "hi", "High"],
  ["zh-CN", "优先级 (1)", ["紧急", "高", "中", "低", "无"], "高", "高"],
] as const)(
  "in %s, names the priorities and finds them by their names",
  async (language, title, names, search, found) => {
    expect(await says(language)).toEqual([title, ...names]);
    expect(await says(language, search)).toEqual([title, found]);
  }
);
