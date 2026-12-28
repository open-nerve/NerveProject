// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import {
  addressNow,
  autoScrollCount,
  tab,
  sourceDate,
  destinationDate,
  first,
  lists,
  writes,
  page,
  mount,
  cards,
  drop,
  pickedUp,
} from "./fake-calendar";
import { act } from "react";
import type { Profile } from "@nerve/api-client";
import { afterEach, expect, it, vi } from "vitest";
import { all, click, get, rest, type } from "@/lib/fake-dom";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { toasts } from "@/lib/fake-toast";
import { loadProjects } from "@/store/project/fake-projects";
import { issueDetailOf, requestedIssue } from "@/store/issue/fake-issues";
import { changedElsewhere } from "@/store/issue/fake-issue-tab";
import { HIGHLIGHT_CLASS } from "@/hooks/use-drop-highlight";
import { dayOf } from "../fake-issue-drag";
import { isAnyDragged } from "@/lib/fake-drag";

const device = vi.hoisted(() => ({ isMobile: false }));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => device }));
afterEach(() => {
  device.isMobile = false;
});

it.each(["Enter", " "])("the calendar card menu is keyboard reachable by %s and does not open peek", async (key) => {
  await mount();
  const button = dayOf(sourceDate).querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')!;
  expect(button).not.toBeNull();
  await act(async () => {
    button.focus();
    button.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    await vi.advanceTimersByTimeAsync(50);
  });
  expect(button.getAttribute("aria-expanded")).toBe("true");
  expect(tab.app.issue.issueDetail.peekIssue).toBeUndefined();
  await act(async () => {
    document
      .querySelector('[role="menu"]:not([inert] *)')!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await vi.advanceTimersByTimeAsync(50);
  });
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(button);
});
it.each(["month", "week"] as const)(
  "real %s dates keep local days across the year boundary and intersect saved filters",
  async (layout) => {
    await mount(layout);
    expect(lists()[0]!.query).toMatchObject({
      group_by: "target_date",
      priority: "urgent",
      target_date: layout === "month" ? "2026-12-15..2027-01-02" : "2026-12-27..2027-01-02",
      limit: layout === "month" ? "4" : "30",
    });
    expect(dayOf(sourceDate).querySelector('button[aria-label="2026-12-31"]')?.textContent?.trim()).toBe("31");
    expect(cards(sourceDate)).toEqual(["first"]);
    expect(cards(destinationDate)).toEqual([]);
  }
);
it("marks each day by its number, the first of a month by its month too", async () => {
  await mount("week");
  const marks = ["2026-12-31", "2027-01-01", "2027-01-02"].map((day) => dayOf(day).firstChild?.textContent);
  expect(marks).toEqual(["31", "Jan 1", "2"]);
});
it("the mobile selected-day section is mounted once", async () => {
  await mount();
  expect([...document.querySelectorAll("p")].filter((node) => node.textContent === "31 December, 2026")).toHaveLength(
    1
  );
});
it("the mobile section makes a new work item on the day chosen, not on the one it showed first", async () => {
  await mount();
  const pressed = (among: ParentNode, selector: string, name: string) =>
    click([...among.querySelectorAll<HTMLElement>(selector)].find((node) => node.textContent?.trim() === name));
  await act(async () => document.querySelector<HTMLElement>(`button[aria-label="${destinationDate}"]`)!.click());
  const section = [...document.querySelectorAll("p")].find(
    (node) => node.textContent === "1 January, 2027"
  )!.parentElement!;
  await pressed(section, "button", "issue.add.label");
  await pressed(document, '[role="menuitem"]', "issue.add.label");
  const name = section.querySelector<HTMLInputElement>('input[name="name"]')!;
  await type(name, "New");
  await act(async () => name.form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  const created = () => tab.nerve.calls.filter((call) => call.method === "POST");
  await until(() => created().length === 1, "the new work item");
  expect(created()[0]!.body).toMatchObject({ name: "New", target_date: destinationDate });
});
it("keeps the navigated week and both date ranges when a confirmed start-of-week preference changes", async () => {
  await mount("week");
  await act(async () =>
    document.querySelector<HTMLButtonElement>('button[aria-label="issue.calendar.next_period"]')!.click()
  );
  await until(() => lists().length === 2, "January week read");
  expect(lists()[1]!.query.target_date).toBe("2027-01-03..2027-01-09");
  await act(async () => lists()[1]!.answer(json(200, { total: 0, groups: [] })));
  const preference = await requestedIssue(
    tab.nerve,
    () => tab.app.user.userProfile.updateUserProfile({ start_of_the_week: 1 }),
    ["PATCH", "/api/v0/me/profile"]
  );
  expect(preference.call.body).toEqual({ start_of_the_week: 1 });
  expect(tab.app.issue.issueCalendarView.getStartAndEndDate("week")).toEqual({
    startDate: "2027-01-03",
    endDate: "2027-01-09",
  });
  const profile: Profile = {
    theme: "system",
    language: "en",
    start_of_the_week: 1,
    is_onboarded: true,
    is_tour_completed: false,
    last_workspace_id: tab.workspace.id,
    updated_at: "2027-01-07T12:00:00Z",
    onboarding_step: { profile_complete: true, workspace_create: true, workspace_invite: true, workspace_join: true },
  };
  await act(async () => {
    preference.call.answer(json(200, profile));
    await preference.promise;
  });
  expect(tab.app.issue.issueCalendarView.getStartAndEndDate("week")).toEqual({
    startDate: "2027-01-04",
    endDate: "2027-01-10",
  });
  expect(tab.app.issue.issueCalendarView.getStartAndEndDate("month")).toEqual({
    startDate: "2026-11-30",
    endDate: "2027-01-03",
  });
  await until(() => lists().length === 3, "confirmed Monday range read");
  expect(lists()[2]!.query).toMatchObject({
    group_by: "target_date",
    priority: "urgent",
    target_date: "2027-01-04..2027-01-10",
    limit: "30",
  });
  await act(async () => lists()[2]!.answer(json(200, { total: 0, groups: [] })));
  expect(dayOf("2027-01-07").querySelector('button[aria-label="2027-01-07"]')?.textContent?.trim()).toBe("7");
});
it("shows a card of the day chosen below the month too, where it is no place that a drop is looked for", async () => {
  await mount();
  const both = [...document.querySelectorAll('[data-issue-id="first"]')];
  expect(both.map((card) => dayOf(sourceDate).contains(card))).toEqual([true, false]);
  expect(both.map((card) => card.hasAttribute("id"))).toEqual([true, false]);
});
it.each([
  {
    does: "shows its preview on a computer, and opens in the peek",
    isMobile: false,
    previews: 1,
    peeked: "first",
    at: "/",
  },
  {
    does: "shows none on a phone, and opens on its page",
    isMobile: true,
    previews: 0,
    peeked: undefined,
    at: "/ws/browse/A-1",
  },
])("a card $does", async ({ isMobile, previews, peeked, at }) => {
  device.isMobile = isMobile;
  await mount();
  const day = dayOf(sourceDate);
  await rest(day.querySelector('[data-issue-id="first"]'));
  expect(all("dialog")).toHaveLength(previews);
  await click(get("link", "first", day));
  expect([tab.app.issue.issueDetail.peekIssue?.issueId, addressNow()]).toEqual([peeked, at]);
  if (isMobile) expect(all("dialog")).toHaveLength(0);
});
it("date drag has no premature highlight or move, confirms only target_date and does not repeat a same-day drop", async () => {
  await mount();
  await drop();
  await until(() => writes().length === 1, "date PATCH");
  expect(writes()[0]!.body).toEqual({ target_date: destinationDate });
  await act(async () => vi.advanceTimersByTimeAsync(250));
  expect(document.querySelector(`.${HIGHLIGHT_CLASS}`)).toBeNull();
  expect(cards(sourceDate)).toEqual(["first"]);
  expect(cards(destinationDate)).toEqual([]);
  await act(async () =>
    writes()[0]!.answer(
      json(200, {
        ...issueDetailOf("first"),
        ...first,
        target_date: destinationDate,
        updated_at: "2027-01-01T01:00:00Z",
      })
    )
  );
  expect(cards(sourceDate)).toEqual([]);
  expect(cards(destinationDate)).toEqual(["first"]);
  expect(tab.app.issue.projectIssues.getGroupIssueCount(sourceDate)).toBe(0);
  expect(tab.app.issue.projectIssues.getGroupIssueCount(destinationDate)).toBe(1);
  await act(async () => vi.advanceTimersByTimeAsync(250));
  expect(dayOf(destinationDate).querySelector(`.${HIGHLIGHT_CLASS}`)).not.toBeNull();
  await drop(destinationDate);
  expect(writes()).toHaveLength(1);
});
it.each([403, 422])(
  "a %s refusal retains the original day and names the work item with its localized reason, without highlight",
  async (status) => {
    await mount();
    await drop();
    await until(() => writes().length === 1, "date PATCH");
    await act(async () => writes()[0]!.answer(problem(status, status === 403 ? "forbidden" : "validation_failed")));
    await act(async () => vi.advanceTimersByTimeAsync(250));
    expect(cards(sourceDate)).toEqual(["first"]);
    expect(cards(destinationDate)).toEqual([]);
    expect(toasts).toEqual([
      {
        type: "error",
        title: "content_files.input.not_saved.change",
        message: status === 403 ? "errors.forbidden" : "errors.validation_failed",
      },
    ]);
    expect(document.querySelector(`.${HIGHLIGHT_CLASS}`)).toBeNull();
  }
);
it("a date earlier than the start date is refused locally and does not patch", async () => {
  await mount();
  await drop("2026-12-29");
  expect(writes()).toHaveLength(0);
  expect(toasts).toEqual([expect.objectContaining({ message: "issue.calendar.due_before_start" })]);
});
it("a work item that someone else has moved to another day while it was dragged stays there", async () => {
  await mount();
  const dragged = await pickedUp();
  const moved = { ...first, target_date: "2027-01-02", updated_at: "2026-12-31T04:00:00Z" };
  await act(async () => changedElsewhere(tab, moved));
  await until(() => lists().length === 2, "the list read again");
  const groups = [{ key: "2027-01-02", total: 1, data: [moved], next_cursor: null }];
  await act(async () => lists()[1]!.answer(json(200, { total: 1, groups })));
  expect(cards("2027-01-02")).toEqual(["first"]);
  await drop(destinationDate, dragged);
  await act(async () => vi.advanceTimersByTimeAsync(100));
  expect(writes()).toEqual([]);
  expect(cards("2027-01-02")).toEqual(["first"]);
});
it.each([false, true])(
  "once the visible month changes, only a refusal of a drop is told of, success=%s",
  async (success) => {
    await mount();
    await drop();
    await until(() => writes().length === 1, "date PATCH");
    await act(async () =>
      document.querySelector<HTMLButtonElement>('button[aria-label="issue.calendar.next_period"]')!.click()
    );
    await until(() => lists().length === 2, "January");
    await act(async () =>
      writes()[0]!.answer(
        success
          ? json(200, {
              ...issueDetailOf("first"),
              ...first,
              target_date: destinationDate,
              updated_at: "2027-01-01T01:00:00Z",
            })
          : problem(403, "forbidden")
      )
    );
    await act(async () => lists()[1]!.answer(json(200, { total: 0, groups: [] })));
    await act(async () => vi.advanceTimersByTimeAsync(250));
    expect(toasts).toEqual(
      success ? [] : [{ type: "error", title: "content_files.input.not_saved.change", message: "errors.forbidden" }]
    );
    expect(document.querySelector(`.${HIGHLIGHT_CLASS}`)).toBeNull();
  }
);
it.each([false, true])(
  "a superseded month read cannot replace the new month or report its error, failure=%s",
  async (failed) => {
    await mount("month", false);
    await act(async () =>
      document.querySelector<HTMLButtonElement>('button[aria-label="issue.calendar.next_period"]')!.click()
    );
    await until(() => lists().length === 2, "January read");
    expect(lists()[1]!.query.target_date).toBe("2026-12-27..2027-02-06");
    await act(async () => lists()[1]!.answer(json(200, { total: 0, groups: [] })));
    await act(async () => lists()[0]!.answer(failed ? problem(503, "internal_error") : json(200, page())));
    expect(cards(sourceDate)).toEqual([]);
    expect(toasts).toHaveLength(0);
    expect(tab.app.issue.projectIssues.currentList?.scope.query.target_date).toEqual(["2026-12-27..2027-02-06"]);
  }
);

it("calendar auto-scroll registers when the loaded viewport mounts and ends with its host", async () => {
  await mount();
  expect(autoScrollCount()).toBe(1);
  await tab.render(null);
  expect(autoScrollCount()).toBe(0);
});

it("the calendar guest has no creation or add-existing entry and cannot submit a date drag", async () => {
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
    { ...tab.project, member_role: 5, guest_view_all_features: true },
  ]);
  tab.nerve.calls.length = 0;
  await mount();
  expect(
    [...dayOf(destinationDate).querySelectorAll("button")].some((node) => node.textContent === "issue.add.label")
  ).toBe(false);
  expect(await isAnyDragged()).toBe(false);
});

it("a drag begun by a member whom his project has made a guest since sends nothing", async () => {
  await mount();
  const dragged = await pickedUp();
  await act(async () =>
    tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({
      ...project,
      member_role: 5,
      guest_view_all_features: true,
    }))
  );
  await until(() => lists().length === 2, "the guest's list");
  await act(async () => lists()[1]!.answer(json(200, page())));
  await drop(destinationDate, dragged);
  expect(writes()).toHaveLength(0);
});

/** What the header and the day chosen, shown under the days, say. */
const shown = () => ({
  period: document.querySelector(".text-18.outline-none")?.textContent,
  day: [...document.querySelectorAll("p")]
    .map((node) => node.textContent)
    .find((text) => /^\d+ \w+, \d{4}$/.test(text ?? "")),
});
const today = () =>
  click([...document.querySelectorAll<HTMLElement>("button")].find((node) => node.textContent === "common.today"));
/** The night of that day of January goes by, nobody touching the page. */
const midnight = async (day: number) => {
  vi.setSystemTime(new Date(2027, 0, day - 1, 23, 59));
  await act(async () => void (await vi.advanceTimersByTimeAsync(120_000)));
};

/** Answers the read of the days shown, the n-th, with no work items; it is of that range, where one is given. */
const read = async (n: number, range?: string) => {
  await until(() => lists().length === n, "the days shown read");
  if (range) expect(lists()[n - 1]!.query.target_date).toBe(range);
  await act(async () => lists()[n - 1]!.answer(json(200, { total: 0, groups: [] })));
};

it.each([
  { layout: "month", day: 1, before: "December 2026", after: "January 2027", range: "2026-12-27..2027-02-06" },
  { layout: "week", day: 3, before: "Dec 2026 - Jan 2027", after: "January 2027", range: "2027-01-03..2027-01-09" },
] as const)(
  "a $layout left open at today goes on to the new day's; one gone to stays",
  async ({ layout, day, before, after, range }) => {
    await mount(layout);
    await today();
    expect(shown()).toEqual({ period: before, day: "31 December, 2026" });
    await midnight(day);
    await read(2, range);
    expect(shown()).toEqual({ period: after, day: `${day} January, 2027` });

    await click(document.querySelector<HTMLElement>('button[aria-label="issue.calendar.previous_period"]'));
    await read(3);
    vi.setSystemTime(new Date(2027, 1, 10, 9));
    await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
    expect(shown()).toEqual({ period: before, day: "10 February, 2027" });
  }
);

it("the day chosen stays past midnight, till today is gone back to", async () => {
  await mount();
  await click(document.querySelector<HTMLElement>(`button[aria-label="2026-12-30"]`));
  await midnight(1);
  expect(shown().day).toBe("30 December, 2026");
  await today();
  await read(2);
  expect(shown()).toEqual({ period: "January 2027", day: "1 January, 2027" });
});
