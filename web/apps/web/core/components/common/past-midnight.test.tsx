// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A page left open overnight goes by the new day without being touched: what a snooze has to go, what was made today,
// the first day a date may be chosen of. The parts and the stores are real; a date's own control is a stand-in that says
// the first day it offers.
import { act, useLayoutEffect, type ReactNode } from "react";
import { autorun } from "mobx";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ModalCore } from "@nerve/ui";
import { renderFormattedPayloadDate } from "@nerve/utils";
import type { RootStore } from "@/store/root.store";
import { CreateApiTokenForm } from "@/components/api-token/modal/form";
import { ApiTokenListItem } from "@/components/api-token/token-list-item";
import { DateFilterModal } from "@/components/core/filters/date-filter-modal";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { filterCycleRows } from "@/components/cycles/cycles-view";
import { CycleForm } from "@/components/cycles/form";
import { CycleSidebarHeader } from "@/components/cycles/progress-sidebar/sidebar-header";
import { offeredOn } from "@/components/intake/content/header/intake-actions";
import { IntakeStatusChip } from "@/components/intake/content/header/status-chip";
import { IntakeAppliedFilters } from "@/components/intake/filters/applied";
import { IntakeIssueProperties } from "@/components/intake/modals/create-modal/issue-properties";
import { IntakeIssueSnoozeModal } from "@/components/intake/modals/snooze-issue-modal";
import { IntakePageStateProvider, useIntakePageState } from "@/components/intake/page-state";
import { filterModuleRows } from "@/components/modules/modules-list-view";
import { useViewsPageState, ViewsPageStateProvider } from "@/components/views/page-state";
import { ProjectViewsList } from "@/components/views/views-list";
import { NotificationPageStateProvider } from "@/components/workspace-notifications/page-state";
import { NotificationSnoozeModal } from "@/components/workspace-notifications/card/snooze-modal";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { presetRange } from "@/lib/intake/filters";
import { notificationOf } from "@/store/notification/fake-notifications";
import { isSnoozed } from "@/lib/notification/filters";
import { rowOf } from "@/store/planning/fake-cycles";
import { moduleRowOf } from "@/store/planning/fake-modules";
import { cycleOf, loadArchivedProjects, loadProjects, moduleOf, projectOf } from "@/store/project/fake-projects";
import { viewOf } from "@/store/views/fake-views";

const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/components/views/views-page", () => ({ useViewsPage: () => ({ openCreate: () => {} }) }));
vi.mock("@/components/views/view-list-item", () => ({
  ViewListItem: ({ view }: { view: { name: string } }) => <b>{view.name}</b>,
}));
vi.mock("@/components/dropdowns/date", () => ({
  DateDropdown: ({ minDate, value }: { minDate?: Date; value?: Date | string | null }) => (
    <time>{`from ${renderFormattedPayloadDate(minDate)}${value ? `, ${renderFormattedPayloadDate(value)}` : ""}`}</time>
  ),
}));
vi.mock("@/components/dropdowns/date-range", () => ({
  DateRangeDropdown: ({ minDate }: { minDate?: Date }) => <time>{`from ${renderFormattedPayloadDate(minDate)}`}</time>,
}));

let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
beforeEach(async () => {
  tab = await issueSelectionTab();
  bound.app = tab.app;
  vi.setSystemTime(new Date(2026, 9, 12, 23, 59));
});
afterEach(async () => tab.close());

const show = (place: ReactNode) =>
  tab.render(
    <MemoryRouter initialEntries={["/ws/projects/A"]}>
      <Routes>
        <Route path="/:workspaceSlug/projects/:projectId" element={place} />
      </Routes>
    </MemoryRouter>
  );
/** The night goes by, nobody touching the page. */
const midnight = () => act(async () => void (await vi.advanceTimersByTimeAsync(120_000)));
const offered = () => [...document.querySelectorAll("time")].map((element) => element.textContent);
const text = () => document.body.textContent;
const moment = (day: number, hour = 0) => new Date(2026, 9, day, hour).toISOString();
const nothing = async () => {};

const project = projectOf("A", "id-ws", { id: "A" });
const cycle = cycleOf(project, "Sprint", { status: "current", start_date: "2026-10-12", end_date: "2026-10-20" });
const notification = notificationOf("one");
const submission = { name: "", description_html: "", label_ids: [], assignee_ids: [], target_date: "" };

it.each([
  [
    "a new cycle",
    () => (
      <ModalCore isOpen handleClose={nothing}>
        <CycleForm workspaceSlug="ws" projectId="A" editing busy={false} onSubmit={nothing} onCancel={nothing} />
      </ModalCore>
    ),
    "2026-10-12",
    "2026-10-13",
  ],
  [
    "a cycle's days",
    () => <CycleSidebarHeader cycle={cycle} workspaceSlug="ws" projectId="A" handleClose={nothing} />,
    "2026-10-12",
    "2026-10-13",
  ],
  [
    "a submission's due date",
    () => <IntakeIssueProperties projectId="A" data={{ ...submission, priority: "none" }} change={nothing} />,
    "2026-10-12",
    "2026-10-13",
  ],
  [
    "a notification's snooze",
    () => (
      <NotificationPageStateProvider>
        <NotificationSnoozeModal notification={notification} onClose={nothing} />
      </NotificationPageStateProvider>
    ),
    "2026-10-12",
    "2026-10-13",
  ],
  [
    "a snooze in the intake",
    () => <IntakeIssueSnoozeModal value={null} onClose={nothing} onSubmit={nothing} />,
    "2026-10-13, 2026-10-13",
    "2026-10-14, 2026-10-14",
  ],
  [
    "another day for a snooze",
    () => <IntakeIssueSnoozeModal value={moment(20)} onClose={nothing} onSubmit={nothing} />,
    "2026-10-13, 2026-10-20",
    "2026-10-14, 2026-10-20",
  ],
] as const)("%s offers the days from the new day on", async (_, place, before, after) => {
  await show(place());
  expect(offered()).toEqual([`from ${before}`]);
  await midnight();
  expect(offered()).toEqual([`from ${after}`]);
});

it("a snooze opened just after the computer woke on another day offers that day's, and the page goes on to it too", async () => {
  const chip = <IntakeStatusChip intake={{ status: "snoozed", snoozed_till: moment(20), duplicate_to_id: null }} />;
  await show(chip);
  expect(text()).toContain("description 8");
  // no timer has run on in the meantime
  vi.setSystemTime(new Date(2026, 9, 14, 9));
  await show(
    <>
      {chip}
      <IntakeIssueSnoozeModal value={null} onClose={nothing} onSubmit={nothing} />
    </>
  );
  expect(offered()).toEqual(["from 2026-10-15, 2026-10-15"]);
  expect(text()).toContain("description 6");
});

it("a token's last day is the day after the new day at the earliest", async () => {
  await show(
    <ModalCore isOpen handleClose={nothing}>
      <CreateApiTokenForm neverExpires={false} handleClose={nothing} toggleNeverExpires={nothing} onSubmit={nothing} />
    </ModalCore>
  );
  const pick = (label: string) =>
    act(async () =>
      [...document.querySelectorAll<HTMLElement>("button")].find((one) => one.textContent === label)!.click()
    );
  await pick("account_settings.api_tokens.expiry.set");
  await act(async () => [...document.querySelectorAll<HTMLElement>('[role="option"]')].at(-1)!.click());
  expect(offered()).toEqual(["from 2026-10-13"]);
  await midnight();
  expect(offered()).toEqual(["from 2026-10-14"]);
});

it("a token's list says that it has expired once it has", async () => {
  const token = { id: "t-1", label: "deploy", description: "", last_used_at: null, created_at: moment(1) };
  await show(<ApiTokenListItem token={{ ...token, expires_at: moment(13) }} />);
  expect(text()).toContain("account_settings.api_tokens.active");
  await midnight();
  expect(text()).toContain("account_settings.api_tokens.expired");
  expect(text()).not.toContain("account_settings.api_tokens.active");
});

it("a filter by days of one's own starts at the new day until a day is chosen, and keeps the one that is", async () => {
  const applied: string[][] = [];
  await show(<DateFilterModal title="Due date" isOpen handleClose={nothing} onSelect={(days) => applied.push(days)} />);
  const press = (selector: string, label: string) =>
    act(async () =>
      [...document.querySelectorAll<HTMLElement>(selector)].find((one) => one.textContent === label)!.click()
    );
  await press("button", "date_filter.apply");
  await midnight();
  await press("button", "date_filter.apply");
  // the last day of the second calendar, which shows the month after
  await press('[role="grid"][aria-label="November 2026"] button', "20");
  vi.setSystemTime(new Date(2026, 9, 14, 23, 59));
  await midnight();
  await press("button", "date_filter.apply");
  expect(applied).toEqual([
    ["2026-10-12;after", "2026-11-12;before"],
    ["2026-10-13;after", "2026-11-13;before"],
    ["2026-10-15;after", "2026-11-20;before"],
  ]);
});

it("a snoozed submission says the days it has to go, and is pending once its day has come", async () => {
  await show(<IntakeStatusChip intake={{ status: "snoozed", snoozed_till: moment(14), duplicate_to_id: null }} />);
  expect(text()).toContain("description 2");
  await midnight();
  expect(text()).toContain("description 1");
  await act(async () => void (await vi.advanceTimersByTimeAsync(24 * 60 * 60_000)));
  expect(text()).toContain("pending");
});

it("what is offered on a snoozed submission, and whether a notification is still snoozed, change as the snooze ends", () => {
  const detail = {
    ...issueDetailOf("x"),
    intake: { status: "snoozed", snoozed_till: moment(13), duplicate_to_id: null },
  } as const;
  const actions: boolean[] = [];
  const snoozed: boolean[] = [];
  const stop = [
    autorun(() =>
      actions.push(
        offeredOn(detail, { ...project, intake_view: true }, { triage: true, delete: false }, "page").includes(
          "unsnooze"
        )
      )
    ),
    autorun(() => snoozed.push(isSnoozed({ ...notification, snoozed_till: moment(13) }))),
  ];
  vi.advanceTimersByTime(120_000);
  expect([actions, snoozed]).toEqual([
    [true, false],
    [true, false],
  ]);
  for (const end of stop) end();
});

/** The place under the page's state, which starts as given. */
function Chosen({ children }: { children: ReactNode }) {
  const { setChoices } = useViewsPageState();
  useLayoutEffect(
    () => setChoices((held) => ({ ...held, filters: { ...held.filters, created_at: ["today;custom;custom"] } })),
    [setChoices]
  );
  return children;
}
it("the views made today are yesterday's", async () => {
  const views = [viewOf(project, "Made on the 12th", "me", { created_at: moment(12, 9) })];
  await show(
    <ViewsPageStateProvider>
      <Chosen>
        <ProjectViewsList workspaceSlug="ws" projectId="A" views={views} />
      </Chosen>
    </ViewsPageStateProvider>
  );
  expect(text()).toBe("Made on the 12th");
  await midnight();
  expect(text()).not.toContain("Made on the 12th");
});

it("the cycles, the modules and the projects of today are yesterday's", async () => {
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
    { ...project, created_at: moment(12, 9) },
  ]);
  await loadArchivedProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  const { projectFilter } = tab.app.projectRoot;
  projectFilter.updateFilters("ws", { created_at: ["today;custom;custom"] });
  const row = rowOf(cycle);
  const item = moduleRowOf(moduleOf(project, "Auth", { start_date: "2026-10-12" }));
  const filters = { start_date: ["today;custom;custom"] };
  const shown: unknown[] = [];
  const stop = autorun(() =>
    shown.push([
      filterCycleRows(["c"], () => row, filters, "").length,
      filterModuleRows(["m"], () => item, filters, "").length,
      tab.app.projectRoot.project.filteredProjectIds?.length,
    ])
  );
  await vi.advanceTimersByTimeAsync(120_000);
  expect(shown.at(0)).toEqual([1, 1, 1]);
  expect(shown.at(-1)).toEqual([0, 0, 0]);
  stop();
});

function SubmittedToday({ children }: { children: ReactNode }) {
  const { setFilters } = useIntakePageState();
  useLayoutEffect(() => setFilters((held) => ({ ...held, created: presetRange("today", new Date()) })), [setFilters]);
  return children;
}
it("the submissions of today are named yesterday's", async () => {
  await show(
    <IntakePageStateProvider>
      <SubmittedToday>
        <IntakeAppliedFilters projectId="A" />
      </SubmittedToday>
    </IntakePageStateProvider>
  );
  expect(text()).toContain("presets.today");
  await midnight();
  expect(text()).toContain("presets.yesterday");
});
