// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ComponentType } from "react";
import { expect, it } from "vitest";
import { AppliedDateFilters as PlanningDates } from "@/components/planning/applied-date-filters";
import { AppliedDateFilters as ProjectDates } from "@/components/project/applied-filters/date";
import { saidIn } from "@/lib/fake-languages";
import { AppliedDateFilters as ViewDates } from "./date";

// How the filters by a date that a list is under are named beside it, in the texts of both languages: a preset by its
// name in the menu, a day of the calendar as after it or before it. The button that removes each says the same.

/** What the list shows of its filters, and the name of the button that removes each. */
const read = (host: HTMLElement) => [
  [...host.querySelectorAll("span")].map((span) => span.textContent),
  [...host.querySelectorAll("button")].map((button) => button.getAttribute("aria-label")),
];

type Dates = ComponentType<{ editable: boolean; handleRemove: () => void; values: string[] }>;
it.each<{ of: string; Dates: Dates; preset: string; en: string; zh: string }>([
  {
    of: "cycles and modules",
    Dates: PlanningDates,
    preset: "2_weeks;after;fromnow",
    en: "2 weeks from now",
    zh: "2 周后",
  },
  { of: "views", Dates: ViewDates, preset: "1_months;before;fromnow", en: "1 month ago", zh: "1 个月前" },
  { of: "projects", Dates: ProjectDates, preset: "yesterday;custom;custom", en: "Yesterday", zh: "昨天" },
])("a list of $of", async ({ Dates, preset, en, zh }) => {
  const values = [preset, "2026-11-30;after", "2026-12-31;before"];
  const node = <Dates editable handleRemove={() => {}} values={values} />;
  const english = [en, "After Nov 30, 2026", "Before Dec 31, 2026"];
  const chinese = [zh, "晚于 Nov 30, 2026", "早于 Dec 31, 2026"];
  expect(await saidIn("en", node, read)).toEqual([english, english.map((name) => `Remove ${name}`)]);
  expect(await saidIn("zh-CN", node, read)).toEqual([chinese, chinese.map((name) => `移除 ${name}`)]);
});
