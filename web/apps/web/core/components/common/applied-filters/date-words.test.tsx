// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it, vi } from "vitest";
import {
  DATE_AFTER_FILTER_OPTIONS,
  DATE_BEFORE_FILTER_OPTIONS,
  PROJECT_CREATED_AT_FILTER_OPTIONS,
} from "@nerve/constants";
import { saidIn } from "@/lib/fake-languages";
import { AppliedDateFilters } from "./date";

// the texts are the app's own
vi.unmock("@nerve/i18n");

// How the filters by a date that a list is under are named beside it, in the texts of both languages: a preset by its
// name in the menu, a day of the calendar as after it or before it. The button that removes each says the same.

/** What the list shows of its filters, and the name of the button that removes each. */
const read = (host: HTMLElement) => [
  [...host.querySelectorAll("span")].map((span) => span.textContent),
  [...host.querySelectorAll("button")].map((button) => button.getAttribute("aria-label")),
];

it.each([
  {
    of: "cycles and modules",
    presets: DATE_AFTER_FILTER_OPTIONS,
    preset: "2_weeks;after;fromnow",
    en: "2 weeks from now",
    zh: "2 周后",
  },
  {
    of: "views",
    presets: DATE_BEFORE_FILTER_OPTIONS,
    preset: "1_months;before;fromnow",
    en: "1 month ago",
    zh: "1 个月前",
  },
  {
    of: "projects",
    presets: PROJECT_CREATED_AT_FILTER_OPTIONS,
    preset: "yesterday;custom;custom",
    en: "Yesterday",
    zh: "昨天",
  },
])("a list of $of", async ({ presets, preset, en, zh }) => {
  const values = [preset, "2026-11-30;after", "2026-12-31;before"];
  const node = <AppliedDateFilters presets={presets} handleRemove={() => {}} values={values} />;
  const english = [en, "After Nov 30, 2026", "Before Dec 31, 2026"];
  const chinese = [zh, "晚于 2026年11月30日", "早于 2026年12月31日"];
  expect(await saidIn("en", node, read)).toEqual([english, english.map((name) => `Remove ${name}`)]);
  expect(await saidIn("zh-CN", node, read)).toEqual([chinese, chinese.map((name) => `移除 ${name}`)]);
});
