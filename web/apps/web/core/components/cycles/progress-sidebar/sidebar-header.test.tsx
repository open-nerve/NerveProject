// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Cycle } from "@nerve/api-client";
import { datesButton, pickDays, takesDays } from "@/components/dropdowns/fake-calendar";
import { lateSettlingsAnswering, signedIn, switchAccount } from "@/lib/auth/fake-tab";
import { refusal } from "@/lib/fake-refusal";
import { toasts } from "@/lib/fake-toast";
import { cycleOf, projectOf } from "@/store/project/fake-projects";
import { callerInWeb, its, type Caller } from "@/store/user/fake-permissions";
import type { IUserPermissionStore } from "@/store/user/permissions.store";
import { mount, page, renderSidebar, sidebarCycles, unmount } from "./fake-sidebar";

// The head of a cycle's progress sidebar (P5a spec 2.5, R8, R12): its close button, its name and its status as nerve
// gives it, and its days, which the caller changes there while he writes the project and the cycle has neither ended
// nor been archived. A change of days is nerve's to make: the sidebar says so once nerve has made it, and shows nerve's
// days; refused, it says why and shows nerve's days again. The caller's role is the permission store's own, over acme
// and its project web as nerve lists them to him (fake-permissions.ts); the cycles are a stand-in store's, the dates'
// control and its calendar the real ones.

const held = vi.hoisted(() => ({
  cycles: undefined as unknown as ReturnType<typeof sidebarCycles>,
  permissions: undefined as IUserPermissionStore | undefined,
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@/hooks/store/use-cycles", () => ({ useCycles: () => held.cycles }));
vi.mock("@/hooks/store/user", () => ({
  useUserPermissions: () => held.permissions,
  useUserProfile: () => ({ data: { start_of_the_week: 1 } }),
}));
vi.mock("@/hooks/store/use-member", () => ({
  useMember: () => ({ project: { getProjectMemberDetails: () => null } }),
}));
vi.mock("@/hooks/store/use-label", () => ({ useLabel: () => ({ getProjectLabels: () => [] }) }));
// the cycle page's filters, whose values a row of the progress toggles (P5b): none here, so the rows are plain
vi.mock("@/hooks/store/work-item-filters/use-work-item-filters", () => ({
  useWorkItemFilters: () => ({ getFilter: () => undefined, updateFilterValueFromSidebar: () => undefined }),
}));
vi.mock("@/hooks/use-route-workspace", () => ({ useRouteWorkspace: () => null }));
vi.mock("@/components/assets/profile-image", () => ({ ProfileAvatar: () => null }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 10, 11, 12) });
  signedIn();
  toasts.length = 0;
  mount();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const states = {
  draft: { status: "draft", start_date: null, end_date: null },
  upcoming: { status: "upcoming", start_date: "2026-11-16", end_date: "2026-11-22" },
  "in progress": { status: "current", start_date: "2026-11-09", end_date: "2026-11-15" },
  ended: { status: "completed", start_date: "2026-10-26", end_date: "2026-11-01" },
  "archived, ended": { status: "completed", archived_at: "2026-11-02T09:00:00Z" },
  // archived while it had ended, then current again on the project's day (a change of the project's time zone)
  "archived, in progress": { status: "current", archived_at: "2026-11-02T09:00:00Z" },
} satisfies Record<string, Partial<Cycle>>;

/** The caller of a role in acme and in web, at the sidebar of web's cycle Sprint, of state: Sprint. */
async function shown(caller: Caller, state: keyof typeof states) {
  const { permissions, web } = await callerInWeb(caller.workspaceRole, caller.projectRole, caller.guestViewAll);
  held.permissions = permissions;
  const sprint = cycleOf(web, "Sprint", states[state]);
  held.cycles = sidebarCycles(sprint);
  await renderSidebar({ cycleId: sprint.id, projectId: web.id, handleClose: close });
  return sprint;
}
const close = vi.fn();
/** The person presses days of November 2026, one after the other, in the calendar of the dates. */
const pick = (...days: number[]) => pickDays(datesButton(), ...days.map((day) => `2026-11-${day}`));
/** The days the dates say. */
const shownDays = () => datesButton().textContent;
const settle = () => act(async () => vi.advanceTimersByTimeAsync(100));
const success = {
  type: "success",
  title: "project_cycles.action.update.success.title",
  message: "project_cycles.action.update.success.description",
};

it("names its close button, and shows the cycle's name and its status as nerve gives it", async () => {
  close.mockReset();
  await shown(its.member, "in progress");
  const button = page.host?.querySelector<HTMLButtonElement>('button[aria-label="close"]');
  await act(async () => button?.click());
  expect(close).toHaveBeenCalledOnce();
  expect(page.host?.querySelector("h4")?.textContent).toBe("Sprint");
  expect(page.host?.textContent).toContain("project_cycles.status.in_progress");
});

it.each([
  { ...its.admin, state: "upcoming", editable: true },
  { ...its.member, state: "in progress", editable: true },
  { ...its.memberAdmin, state: "draft", editable: true },
  { ...its.guest, state: "upcoming", editable: false },
  { ...its.guestAdmin, state: "upcoming", editable: false },
  { ...its.guestAdminSeesAll, state: "upcoming", editable: true },
  { ...its.guestSeesAll, state: "upcoming", editable: false },
  { ...its.outsider, state: "upcoming", editable: false },
  { ...its.admin, state: "ended", editable: false },
  { ...its.admin, state: "archived, ended", editable: false },
  { ...its.admin, state: "archived, in progress", editable: false },
] as const)("lets $who change the days of a cycle $state: $editable", async ({ state, editable, ...caller }) => {
  await shown(caller, state);
  expect(takesDays()).toBe(editable);
});

it("changes the days once nerve has: no success until it answers, then nerve's days", async () => {
  const sprint = await shown(its.member, "upcoming");
  expect(shownDays()).toBe("Nov 16 - 22, 2026");
  await pick(16, 25);
  expect(held.cycles.update).toHaveBeenCalledExactlyOnceWith(sprint.id, {
    start_date: "2026-11-16",
    end_date: "2026-11-25",
  });
  // out: the days picked show, no other may be picked, their button keeps the focus, and nothing is said yet
  expect(shownDays()).toBe("Nov 16 - 25, 2026");
  expect(takesDays()).toBe(false);
  await settle();
  expect([document.activeElement, toasts]).toEqual([datesButton(), []]);
  await act(async () => held.cycles.sent[0]?.change.answer({ ...sprint, end_date: "2026-11-25" }));
  await settle();
  expect(toasts).toEqual([success]);
  expect(shownDays()).toBe("Nov 16 - 25, 2026");
  expect(takesDays()).toBe(true);
  expect(document.activeElement).toBe(datesButton());
});

it("says nerve's refusal of the days, never success, and shows nerve's days again", async () => {
  await shown(its.member, "upcoming");
  await pick(16, 25);
  await act(async () => held.cycles.sent[0]?.change.refuse(refusal(409, "planning.cycle_dates_overlap")));
  await settle();
  expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.planning_cycle_dates_overlap" }]);
  expect(shownDays()).toBe("Nov 16 - 22, 2026");
  expect(takesDays()).toBe(true);
});

it("gives a draft its days in one change, once both are picked: nerve takes the days as a pair", async () => {
  const draft = await shown(its.member, "draft");
  await pick(16);
  expect(held.cycles.update).not.toHaveBeenCalled();
  expect(shownDays()).toBe("Nov 16, 2026");
  await pick(20);
  expect(held.cycles.update).toHaveBeenCalledExactlyOnceWith(draft.id, {
    start_date: "2026-11-16",
    end_date: "2026-11-20",
  });
});

it.each([16, 19, 22, 25])(
  "sends nothing for one day picked, the %i, and shows the cycle's days once left",
  async (day) => {
    await shown(its.member, "upcoming");
    await pick(day);
    expect(shownDays()).toBe(`Nov ${day}, 2026`);
    await act(async () => datesButton().click());
    await settle();
    expect(shownDays()).toBe("Nov 16 - 22, 2026");
    expect(held.cycles.update).not.toHaveBeenCalled();
  }
);

it.each([12, 13, 20])("ends a cycle in progress on the day picked, the %i, its start gone by and kept", async (day) => {
  const sprint = await shown(its.member, "in progress");
  await pick(day);
  expect(held.cycles.update).toHaveBeenCalledExactlyOnceWith(sprint.id, {
    start_date: "2026-11-09",
    end_date: `2026-11-${day}`,
  });
});

it("sends nothing for the days the cycle already has", async () => {
  await shown(its.member, "upcoming");
  await pick(16, 22);
  expect(held.cycles.update).not.toHaveBeenCalled();
  expect(shownDays()).toBe("Nov 16 - 22, 2026");
});

const leavings = [
  { leaves: "its page has gone", leave: () => unmount() },
  { leaves: "the tab has moved to another account", leave: async () => switchAccount() },
];
const settlings = lateSettlingsAnswering(cycleOf(projectOf("WEB", "id-acme"), "Sprint", states.upcoming));
it.each(
  leavings.flatMap(({ leaves, leave }) =>
    settlings.map(({ settles, settle: settleChange }) => ({ leaves, leave, settles, settleChange }))
  )
)("says nothing of a change of days that $settles once $leaves", async ({ leave, settleChange }) => {
  await shown(its.member, "upcoming");
  await pick(16, 25);
  await leave();
  await act(async () => {
    const change = held.cycles.sent[0]?.change;
    if (change) settleChange(change);
  });
  await settle();
  expect(toasts).toEqual([]);
});
