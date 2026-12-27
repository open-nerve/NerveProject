// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { emptyShown, shown } from "@/lib/fake-controls";
import { cycleOf, moduleOf, projectOf, stateOf } from "@/store/project/fake-projects";
import { CycleDropdownBase } from "./cycle/base";
import { MemberDropdownBase } from "./member/base";
import { ModuleDropdownBase } from "./module/base";
import { PriorityDropdown } from "./priority";
import { ProjectDropdownBase } from "./project/base";
import { WorkItemStateDropdownBase } from "./state/base";

// What the list of every property's dropdown has in common, whatever the property: where it stands and opens, what it
// says, and that on a phone its search does not take the focus as it opens, whose keyboard would cover the list. The
// select is a stand-in that keeps the props it is given (fake-controls.ts).

const device = vi.hoisted(() => ({ isMobile: false }));
vi.mock("@nerve/ui", async () => ({ ...(await import("@/lib/fake-controls")), Spinner: () => null }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => device }));
vi.mock("react-router", () => ({ useParams: () => ({ workspaceSlug: "acme" }) }));
vi.mock("@/hooks/use-route-workspace", () => ({ useRouteWorkspace: () => undefined }));
vi.mock("@/hooks/store/user", () => ({ useUser: () => ({ data: undefined }) }));
vi.mock("@/hooks/store/use-member", () => ({
  useMember: () => ({ workspace: { isUserSuspended: () => false }, getUserDetails: () => undefined }),
}));
vi.mock("./member/avatar", () => ({ ButtonAvatars: () => null }));

beforeEach(() => {
  device.isMobile = false;
  emptyShown();
});

const none = () => undefined;
const web = projectOf("WEB", "w");
const todo = stateOf(web, "Todo", "unstarted", 1, { id: "one" });
const given = {
  buttonVariant: "border-with-text",
  buttonContainerClassName: "caller-button",
  className: "caller-place",
  disabled: true,
  onChange: none,
  onClose: none,
  placement: "top-end",
  tabIndex: 3,
} as const;
type Reading = { isInitializing?: boolean; readStatus?: ReactNode };
interface Dropdown {
  of: string;
  draw: (reading?: Reading) => ReactNode;
  /** Whether what it offers is read, which it may be waiting for or be refused. */
  isRead: boolean;
}
const dropdowns: Dropdown[] = [
  {
    of: "state",
    isRead: true,
    draw: (reading) => (
      <WorkItemStateDropdownBase
        {...given}
        {...reading}
        getStateById={() => todo}
        getStatePercentageInGroup={none}
        projectId="p"
        stateIds={["one"]}
        value={null}
      />
    ),
  },
  {
    of: "cycle",
    isRead: true,
    draw: (reading) => (
      <CycleDropdownBase
        {...given}
        {...reading}
        getCycleById={none}
        options={[cycleOf(web, "Cycle 1", { id: "one" })]}
        value={null}
      />
    ),
  },
  {
    of: "module",
    isRead: true,
    draw: (reading) => (
      <ModuleDropdownBase
        {...given}
        {...reading}
        getModuleById={none}
        options={[moduleOf(web, "Module 1", { id: "one" })]}
        value={[]}
      />
    ),
  },
  {
    of: "member",
    isRead: true,
    draw: (reading) => (
      <MemberDropdownBase
        {...given}
        {...reading}
        getUserDetails={none}
        memberIds={["one"]}
        multiple={false}
        value={null}
      />
    ),
  },
  { of: "priority", isRead: false, draw: () => <PriorityDropdown {...given} value="none" /> },
  {
    of: "project",
    isRead: false,
    draw: () => <ProjectDropdownBase {...given} getProjectById={none} projectIds={[]} multiple={false} value={null} />,
  },
];
/** The props the list of node is given. */
function listOf(node: ReactNode) {
  emptyShown();
  renderToStaticMarkup(node);
  return shown.searchSelects[0] as unknown as Record<string, unknown>;
}

it.each(dropdowns)("the $of's list stands and opens as every property's", ({ draw }) => {
  const list = listOf(draw());
  expect(list).toMatchObject({
    disabled: true,
    placement: "top-end",
    tabIndex: 3,
    className: "h-full shrink caller-place",
    optionsClassName: "w-48",
    searchPlaceholder: expect.stringContaining("search"),
    loadingMessage: expect.stringContaining("loading"),
    noResultsMessage: "no_matching_results",
    popperModifiers: [{ name: "preventOverflow", options: { padding: 12 } }],
  });
  const button = String(list.customButtonClassName).split(" ");
  expect(["group", "h-full", "max-w-full", "hover:bg-transparent", "caller-button"]).toSatisfy((classes: string[]) =>
    classes.every((one) => button.includes(one))
  );
});

it.each(dropdowns)("focuses the search as the $of list opens on a desktop, not on a phone", ({ draw }) => {
  const focused = [false, true].map((isMobile) => {
    device.isMobile = isMobile;
    return listOf(draw()).focusSearchOnOpen;
  });
  expect(focused).toEqual([true, false]);
});

it.each(dropdowns.filter(({ isRead }) => isRead))(
  "the $of's list waits for what it offers, and says why it has none",
  ({ draw }) => {
    expect(listOf(draw()).options).toMatchObject([{ value: "one" }]);
    expect(listOf(draw({ isInitializing: true })).options).toBeUndefined();
    const refused = listOf(draw({ readStatus: "Could not be read" }));
    expect([refused.options, refused.footerOption, refused.noResultsMessage]).toEqual([[], "Could not be read", ""]);
  }
);
