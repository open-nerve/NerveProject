// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DATE_AFTER_FILTER_OPTIONS, DATE_BEFORE_FILTER_OPTIONS } from "@nerve/constants";
import { AppliedStatusFilters as CycleStatus } from "@/components/cycles/applied-filters/status";
import { AppliedStatusFilters as ModuleStatus } from "@/components/modules/applied-filters/status";
import { AppliedAccessFilters } from "@/components/project/applied-filters/access";
import { AppliedProjectDisplayFilters } from "@/components/project/applied-filters/project-display-filters";
import { AppliedDateFilters } from "./date";
import { AppliedMembersFilters } from "./members";

// The values a list is filtered by, whatever the list: each by its name, on the list's own ground, with a button named
// as removing it, which tells its value; a member the workspace does not know is left out, but of a module's list, which
// names him as a former one.

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@/components/assets/profile-image", () => ({ ProfileAvatar: () => <i /> }));
vi.mock("@/hooks/use-route-workspace", () => ({ useRouteWorkspace: () => ({ id: "w-acme", slug: "acme" }) }));
const bob = { id: "u-bob", display_name: "bob" };
vi.mock("@/hooks/store/use-member", () => ({
  useMember: () => ({ getUserDetails: (id: string) => (id === "u-bob" ? bob : undefined) }),
}));

const removed = vi.fn();
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  removed.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

type Draw = (given: { values: never[]; handleRemove: (value: unknown) => void }) => ReactNode;
interface Case {
  of: string;
  draw: Draw;
  values: string[];
  names: string[];
  ground: string;
  /** Whether the name keeps its case where the bar around it capitalizes (the projects'); unsaid, no bar of its does. */
  keepsCase?: boolean;
  /** Those the page cannot name, left out. */
  leftOut?: string[];
}
const cases: Case[] = [
  {
    of: "a cycle's status",
    draw: (given) => <CycleStatus {...given} />,
    values: ["completed", "draft"],
    names: ["project_cycles.status.completed", "project_cycles.status.draft"],
    ground: "text-success-primary",
  },
  {
    of: "a module's status",
    draw: (given) => <ModuleStatus {...given} />,
    values: ["paused"],
    names: ["project_modules.status.paused"],
    ground: "bg-layer-3",
  },
  {
    of: "a module's members",
    draw: (given) => <AppliedMembersFilters {...given} className="bg-layer-3" formerMember="Former" />,
    values: ["u-bob", "u-gone"],
    names: ["bob", "Former"],
    ground: "bg-layer-3",
    keepsCase: true,
  },
  {
    of: "a cycle's or a module's days",
    draw: (given) => <AppliedDateFilters {...given} presets={DATE_AFTER_FILTER_OPTIONS} className="bg-layer-3" />,
    values: ["1_weeks;after;fromnow"],
    names: ["date_filter.one_week_from_now"],
    ground: "bg-layer-3",
    keepsCase: true,
  },
  {
    of: "a view's days",
    draw: (given) => <AppliedDateFilters {...given} presets={DATE_BEFORE_FILTER_OPTIONS} />,
    values: ["1_weeks;before;fromnow"],
    names: ["date_filter.one_week_ago"],
    ground: "bg-layer-1",
    keepsCase: true,
  },
  {
    of: "a view's makers",
    draw: (given) => <AppliedMembersFilters {...given} />,
    values: ["u-bob"],
    names: ["bob"],
    ground: "bg-layer-1",
    keepsCase: true,
    leftOut: ["u-gone"],
  },
  {
    of: "a project's access",
    draw: (given) => <AppliedAccessFilters {...given} />,
    values: ["2", "0"],
    names: ["workspace_projects.network.public.title", "workspace_projects.network.private.title"],
    ground: "bg-layer-1",
    keepsCase: false,
  },
  {
    of: "the projects the caller asks for",
    draw: (given) => <AppliedProjectDisplayFilters {...given} />,
    values: ["my_projects"],
    names: ["workspace_projects.scope.my_projects"],
    ground: "bg-layer-1",
    keepsCase: false,
  },
];

it.each(cases)("$of", async ({ draw, values, names, ground, keepsCase, leftOut = [] }) => {
  await act(async () =>
    root.render(<>{draw({ values: [...values, ...leftOut] as never[], handleRemove: removed })}</>)
  );
  const shown = [...host.children] as HTMLElement[];
  expect(shown.map((one) => one.textContent)).toEqual(names);
  expect(shown[0]!.classList.contains(ground)).toBe(true);
  if (keepsCase !== undefined) expect(!!shown[0]!.querySelector(".normal-case")).toBe(keepsCase);
  const buttons = [...host.querySelectorAll("button")];
  expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual(
    names.map((name) => `common.remove_item ${name}`)
  );
  await act(async () => buttons.forEach((button) => button.click()));
  expect(removed.mock.calls).toEqual(values.map((value) => [value]));
});
