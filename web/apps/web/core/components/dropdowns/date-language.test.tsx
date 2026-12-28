// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { saidIn } from "@/lib/fake-languages";
import { DateDropdown } from "./date";
import { MergedDateDisplay } from "./merged-date";

// the texts are the app's own
vi.unmock("@nerve/i18n");

// A date and the calendar it is picked in, in each of the page's languages: what is shown, and what a screen reader
// reads of the calendar's controls and days. The English is the calendar's own.

vi.mock("@/hooks/store/user", () => ({ useUserProfile: () => ({ data: { start_of_the_week: 1 } }) }));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 24, 12), toFake: ["Date"] });
  return () => vi.useRealTimers();
});

const LANGUAGES = [
  {
    language: "en",
    shown: "Dec 04, 2026",
    month: "December 2026",
    controls: ["Go to the Previous Month", "Go to the Next Month", "Choose the Month", "Choose the Year"],
    weekdays: ["Monday", "Mo"],
    days: ["Friday, December 4th, 2026, selected", "Today, Thursday, December 24th, 2026"],
    range: "Nov 24 - Dec 06, 2026",
  },
  {
    language: "zh-CN",
    shown: "2026年12月4日",
    month: "2026年12月",
    controls: ["上个月", "下个月", "选择月份", "选择年份"],
    weekdays: ["星期一", "一"],
    days: ["2026年12月4日 星期五，已选择", "今天，2026年12月24日 星期四"],
    range: "2026年11月24日 - 12月6日",
  },
] as const;

const names = (selector: string) =>
  Array.from(document.querySelectorAll(selector), (element) => element.getAttribute("aria-label"));

it.each(LANGUAGES)("shows a day and its calendar in $language", async (expected) => {
  const date = <DateDropdown value="2026-12-04" onChange={() => {}} buttonVariant="border-with-text" />;
  const said = await saidIn(expected.language, date, async (host) => {
    const button = host.querySelector("button")!;
    const shown = button.textContent;
    await act(async () => button.click());
    const weekday = document.querySelector("th")!;
    return {
      shown,
      month: document.querySelector('[role="grid"]')?.getAttribute("aria-label"),
      controls: [...names(".rdp-nav button"), ...names(".rdp-dropdowns select")],
      weekdays: [weekday.getAttribute("aria-label"), weekday.textContent],
      days: names('td[data-selected="true"] button, td[data-today="true"] button'),
    };
  });
  const { language: _, range: __, ...page } = expected;
  expect(said).toEqual(page);
});

it.each(LANGUAGES)("shows a range of days in $language", async ({ language, range }) => {
  const days = <MergedDateDisplay startDate="2026-11-24" endDate="2026-12-06" />;
  expect(await saidIn(language, days, (host) => host.textContent)).toBe(range);
});
