// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DATE_BEFORE_FILTER_OPTIONS, PROJECT_CREATED_AT_FILTER_OPTIONS } from "@nerve/constants";
import { FilterDate } from "@/components/common/filters/date";
import { FilterMembers } from "@/components/common/filters/members";
import { FilterStatus as CycleStatus } from "@/components/cycles/dropdowns/filters/status";
import {
  FilterAssignees,
  FilterDueDate,
  FilterPriority,
  FilterProjects,
  FilterStartDate,
  FilterState,
  FilterStateGroup,
} from "@/components/issues/issue-layouts/filters/header/filters";
import { FilterStatus as ModuleStatus } from "@/components/modules/dropdowns/filters/status";
import { FilterAccess } from "@/components/project/dropdowns/filters/access";
import { projectOf, stateOf } from "@/store/project/fake-projects";

// Each filter of the filters' menus, whatever the list: its name with how many of its options are on, which hides and
// shows them; each option pressed is told; the search narrows them by name; five of a long list until the person asks
// for all; and of the days, one of his own, which a dialog picks and a press takes off.

vi.mock("@/lib/auth/api-client", () => ({ tokenManager: undefined, publicClient: undefined }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@/components/assets/profile-image", () => ({ ProfileAvatar: () => null }));
vi.mock("@/hooks/use-route-workspace", () => ({ useRouteWorkspace: () => undefined }));
vi.mock("@/hooks/store/user", () => ({ useUser: () => ({ data: { id: "u-5" } }) }));
// seven of each, u-1 named the last by the alphabet and u-7 the first; the caller is u-5
const seven = ["u-1", "u-2", "u-3", "u-4", "u-5", "u-6", "u-7"];
const nameOf = (id: string) => `Name ${9 - Number(id.at(-1))}`;
vi.mock("@/hooks/store/use-member", () => ({
  useMember: () => ({
    getUserDetails: (id: string) => (id === "u-gone" ? undefined : { id, display_name: nameOf(id) }),
  }),
}));
const web = projectOf("WEB", "w-acme");
vi.mock("@/hooks/store/use-project", () => ({
  useProject: () => ({ joinedProjectIds: seven, getProjectById: (id: string) => ({ ...web, id, name: nameOf(id) }) }),
}));
vi.mock("@/hooks/store/use-project-state", () => ({
  useProjectState: () => ({ getStatePercentageInGroup: () => undefined }),
}));
const picked = ["2026-11-30;after", "2026-12-31;before"];
vi.mock("@/components/core/filters/date-filter-modal", () => ({
  DateFilterModal: (props: { title: string; onSelect: (days: string[]) => void; handleClose: () => void }) => (
    <button
      type="button"
      data-dialog={props.title}
      onClick={() => {
        props.onSelect(picked);
        props.handleClose();
      }}
    />
  ),
}));

const told = vi.fn();
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  told.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

/** What the menu gives each of its filters; some type their values narrower than text. */
interface Given {
  appliedFilters: never[];
  handleUpdate: (value: unknown) => void;
  searchQuery: string;
}
type Draw = (given: Given) => ReactNode;
const show = (draw: Draw, applied: string[] = [], searchQuery = "") =>
  act(async () => root.render(draw({ appliedFilters: applied as never[], handleUpdate: told, searchQuery })));
/** Its options, each by its name, whether it is on, and whether it is marked by a box or, one at a time, a circle. */
const options = () =>
  [...host.querySelectorAll("button[aria-pressed]")].map((button) =>
    [
      button.textContent,
      button.getAttribute("aria-pressed") === "true" ? "on" : "off",
      button.querySelector(".border.rounded-full") ? "circle" : "box",
    ].join(", ")
  );
const names = () => options().map((option) => option.split(", ")[0]);
const heading = () => host.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
const press = (name: string) =>
  act(async () => [...host.querySelectorAll("button")].find((button) => button.textContent === name)!.click());
/** What was told, one value and a list of one alike. */
const values = () => told.mock.calls.map(([value]) => [value].flat());
const NONE = "common.search.no_matches_found";

const states = seven.map((id, n) => ({ ...stateOf(web, nameOf(id), "started", n), id }));
const members = [...seven, "u-gone"];

interface Short {
  of: string;
  title: string;
  draw: Draw;
  /** The options in order, each its value and its name. */
  all: [string, string][];
}
const short: Short[] = [
  {
    of: "a cycle's status",
    title: "project_cycles.filters.status",
    draw: (given) => <CycleStatus {...given} />,
    all: [
      ["current", "project_cycles.status.in_progress"],
      ["upcoming", "project_cycles.status.yet_to_start"],
      ["completed", "project_cycles.status.completed"],
      ["draft", "project_cycles.status.draft"],
    ],
  },
  {
    of: "a module's status",
    title: "project_module.status",
    draw: (given) => <ModuleStatus {...given} />,
    all: ["backlog", "planned", "in-progress", "paused", "completed", "cancelled"].map((value) => [
      value,
      `project_modules.status.${value.replace("-", "_")}`,
    ]),
  },
  {
    of: "a project's access",
    title: "workspace_projects.network.label",
    draw: (given) => <FilterAccess {...given} />,
    all: [
      ["0", "workspace_projects.network.private.title"],
      ["2", "workspace_projects.network.public.title"],
    ],
  },
  {
    of: "a work item's priority",
    title: "common.priority",
    draw: (given) => <FilterPriority {...given} />,
    all: ["urgent", "high", "medium", "low", "none"].map((value) => [value, value]),
  },
  {
    of: "a state's group",
    title: "common.state_group",
    draw: (given) => <FilterStateGroup {...given} />,
    all: ["backlog", "unstarted", "started", "completed", "cancelled"].map((value) => [
      value,
      `project_settings.states.groups.${value}`,
    ]),
  },
];

it.each(short)("$of: its name and options, each told as it is pressed", async ({ title, draw, all }) => {
  await show(draw);
  expect(heading().getAttribute("aria-label")).toBe(title);
  const [first, second] = all as [[string, string], [string, string]];
  await show(draw, [second[0]]);
  expect(heading().getAttribute("aria-label")).toBe(`${title} (1)`);
  expect(options()).toEqual(all.map(([value, name]) => `${name}, ${value === second[0] ? "on" : "off"}, box`));
  await press(first[1]);
  await press(second[1]);
  expect(values()).toEqual([[first[0]], [second[0]]]);

  await act(async () => heading().click());
  expect([heading().getAttribute("aria-expanded"), names()]).toEqual(["false", []]);
  await act(async () => heading().click());
  expect(names()).toHaveLength(all.length);

  await show(draw, [], second[1].toUpperCase());
  expect(names()).toEqual([second[1]]);
  await show(draw, [], "zzz");
  expect([names(), host.textContent]).toEqual([[], `${title}${NONE}`]);
});

interface Long {
  of: string;
  title: string;
  draw: Draw;
  /** Its seven options' names in order while u-2 is on. */
  order: string[];
}
const byName = ["Name 7", "Name 2", "Name 3", "Name 4", "Name 5", "Name 6", "Name 8"];
const callerNext = ["Name 7", "you", "Name 2", "Name 3", "Name 5", "Name 6", "Name 8"];
const long: Long[] = [
  {
    of: "the projects",
    title: "common.project",
    draw: (given) => <FilterProjects {...given} />,
    order: byName,
  },
  {
    of: "the states, in the project's order",
    title: "common.state",
    draw: (given) => <FilterState {...given} states={states} />,
    order: ["Name 7", "Name 8", "Name 6", "Name 5", "Name 4", "Name 3", "Name 2"],
  },
  {
    of: "the assignees",
    title: "common.assignee",
    draw: (given) => <FilterAssignees {...given} memberIds={members} />,
    order: callerNext,
  },
  {
    of: "a project's members",
    title: "Members",
    draw: (given) => <FilterMembers {...given} title="Members" memberIds={members} />,
    order: callerNext,
  },
  {
    of: "a module's members, in the order given",
    title: "Lead",
    draw: (given) => <FilterMembers {...given} title="Lead" memberIds={members} inOrderGiven />,
    order: ["Name 8", "Name 7", "Name 6", "Name 5", "you", "Name 3", "Name 2"],
  },
];

it.each(long)("$of: five of them until all are asked for", async ({ title, draw, order }) => {
  await show(draw, ["u-2"]);
  expect(heading().getAttribute("aria-label")).toBe(`${title} (1)`);
  expect(options()).toEqual(order.slice(0, 5).map((name) => `${name}, ${name === "Name 7" ? "on" : "off"}, box`));
  await press("common.view_all");
  expect(names()).toEqual(order);
  await press("Name 8");
  expect(values()).toEqual([["u-1"]]);
  await press("common.view_less");
  expect(names()).toEqual(order.slice(0, 5));

  // found by its name, the caller too, and with five or fewer nothing more to ask for
  await show(draw, ["u-2"], "name 4");
  expect([names(), host.textContent!.includes("common.view_")]).toEqual([
    [order.includes("you") ? "you" : "Name 4"],
    false,
  ]);
  await show(draw, [], "zzz");
  expect(host.textContent).toBe(`${title}${NONE}`);
});

const fromNow = ["one_week", "two_weeks", "one_month", "two_months"].map((name) => `date_filter.${name}_from_now`);
const ago = ["one_week", "two_weeks", "one_month"].map((name) => `date_filter.${name}_ago`);
interface Days {
  of: string;
  title: string;
  draw: Draw;
  presets: string[];
  first: string;
  mark?: string;
}
const days: Days[] = [
  {
    of: "when a work item starts",
    title: "start_date",
    draw: (given) => <FilterStartDate {...given} />,
    presets: fromNow,
    first: "1_weeks;after;fromnow",
  },
  {
    of: "when a work item is due",
    title: "due_date",
    draw: (given) => <FilterDueDate {...given} />,
    presets: fromNow,
    first: "1_weeks;after;fromnow",
  },
  {
    of: "when a view was made",
    title: "Made",
    draw: (given) => <FilterDate {...given} title="Made" presets={DATE_BEFORE_FILTER_OPTIONS} />,
    presets: ago,
    first: "1_weeks;before;fromnow",
  },
  {
    of: "when a project was made",
    title: "Created",
    draw: (given) => (
      <FilterDate {...given} title="Created" presets={PROJECT_CREATED_AT_FILTER_OPTIONS} multiple={false} />
    ),
    presets: [
      "common.today",
      ...["yesterday", "last_7_days", "last_30_days"].map((name) => `workspace_projects.created_at_filter.${name}`),
    ],
    first: "today;custom;custom",
    mark: "circle",
  },
];

it.each(days)("$of: the presets, and days of one's own", async ({ title, draw, presets, first, mark = "box" }) => {
  const custom = "common.filter_options.custom";
  await show(draw, [first]);
  expect(heading().getAttribute("aria-label")).toBe(`${title} (1)`);
  expect(options()).toEqual([
    `${presets[0]}, on, ${mark}`,
    ...presets.slice(1).map((name) => `${name}, off, ${mark}`),
    `${custom}, off, ${mark}`,
  ]);
  await press(presets[0]!);
  expect(values()).toEqual([[first]]);

  await press(custom);
  const dialog = host.querySelector<HTMLButtonElement>("[data-dialog]")!;
  expect([dialog.dataset.dialog, told.mock.calls.length]).toEqual([title, 1]);
  await act(async () => dialog.click());
  expect([values().at(-1), host.querySelector("[data-dialog]")]).toEqual([picked, null]);

  // on, a press takes the days off, whatever preset is on beside them, and asks for none
  await show(draw, [first, ...picked]);
  expect(options().at(-1)).toBe(`${custom}, on, ${mark}`);
  await press(custom);
  expect([values().at(-1), host.querySelector("[data-dialog]")]).toEqual([picked, null]);

  // the search is of the presets; one's own days stay beside those it finds
  await show(draw, [], presets[1]!);
  expect(names()).toEqual([presets[1], custom]);
  await show(draw, [], "zzz");
  expect(host.textContent).toBe(`${title}${NONE}`);
});
