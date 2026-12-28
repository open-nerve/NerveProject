// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { json, problem } from "@/lib/auth/fake-nerve";
import { switchAccount } from "@/lib/auth/fake-tab";
import { all, pick, press } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { accountOf } from "@/store/member/fake-users";
import { profileOf, seedAccount } from "@/store/user/fake-account";
import { ProfileSettingsLanguageAndTimezonePreferencesList } from "./language-and-timezone-list";

// What the profile settings' preferences send, and what they say of how nerve settled a change (M2 design 7.3, M3
// design 7.1): the time zone, the language and the start of the week. The list, its selects and the stores are real, over
// a fake nerve; the time zones there are to pick are the instance's.

vi.mock("@nerve/i18n", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@/lib/fake-i18n")),
}));
vi.mock("@/services/timezone.service", () => ({
  TimezoneService: class {
    list = async () => [{ value: "Asia/Shanghai", label: "Beijing", utc_offset: "UTC+08:00", gmt_offset: "GMT+08:00" }];
  },
}));

let tab: PageTab;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await pageTab();
  await seedAccount(tab.nerve, tab.app.user, accountOf("me"));
  tab.nerve.calls.length = 0;
  await tab.show(<ProfileSettingsLanguageAndTimezonePreferencesList />);
});

const me = "/api/v0/me";
/** The list's three preferences: the option picked, what the page sends, nerve's answer, and what it says of success. */
const preferences = [
  {
    preference: "the time zone",
    select: 0,
    option: "timezone_places.Asia/Shanghai",
    sends: ["PATCH", me, { user_timezone: "Asia/Shanghai" }],
    made: () => json(200, { ...accountOf("me"), user_timezone: "Asia/Shanghai" }),
    said: "power_k.preferences_actions.toast.timezone.success",
  },
  {
    preference: "the language",
    select: 1,
    option: "中文",
    sends: ["PATCH", `${me}/profile`, { language: "zh-CN" }],
    made: () => json(200, { ...profileOf(), language: "zh-CN" }),
    said: "power_k.preferences_actions.toast.generic.success",
  },
  {
    preference: "the start of the week",
    select: 2,
    option: "monday",
    sends: ["PATCH", `${me}/profile`, { start_of_the_week: 1 }],
    made: () => json(200, { ...profileOf(), start_of_the_week: 1 }),
    said: "power_k.preferences_actions.toast.generic.success",
  },
];
async function change({ select, option }: (typeof preferences)[number]) {
  await press(all("button")[select]);
  await pick(all("option").find((one) => one.textContent?.toLowerCase().includes(option.toLowerCase())));
}

describe("ProfileSettingsLanguageAndTimezonePreferencesList", () => {
  it.each(preferences)("sends $preference picked, and says nerve made the change", async (row) => {
    await change(row);
    expect([tab.sent(), toasts]).toEqual([[row.sends], []]);
    await tab.answer(row.made());
    expect(toasts).toEqual([{ type: "success", title: "toast.success", message: row.said }]);
  });

  it.each(preferences)("says nerve's refusal of $preference in a toast", async (row) => {
    await change(row);
    await tab.answer(problem(403, "forbidden"));
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.forbidden" }]);
  });

  it.each(
    preferences.flatMap((row) => [
      { ...row, settles: "is made", settled: row.made },
      { ...row, settles: "is refused", settled: () => problem(403, "forbidden") },
    ])
  )(
    "says nothing when the change of $preference $settles after another tab moved this one to another account",
    async (row) => {
      await change(row);
      await act(async () => switchAccount());
      await tab.answer(row.settled());
      expect([tab.sent().length, toasts]).toEqual([1, []]);
    }
  );
});
