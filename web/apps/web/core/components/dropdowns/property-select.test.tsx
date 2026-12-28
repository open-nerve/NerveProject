// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { all, escape, host, names, press, type } from "@/lib/fake-dom";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { cycleOf, moduleOf, projectOf, stateOf } from "@/store/project/fake-projects";
import { CycleDropdownBase } from "./cycle/base";
import { MemberDropdownBase } from "./member/base";
import { ModuleDropdownBase } from "./module/base";
import { PriorityDropdown } from "./priority";
import { ProjectDropdownBase } from "./project/base";
import { WorkItemStateDropdownBase } from "./state/base";

// What the list of every property's dropdown has in common, whatever the property: where it stands and opens, and what
// it says; where the focus goes as it opens is phone.test.tsx. The lists and the stores are real.

let tab: PageTab;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await pageTab();
});

const none = () => undefined;
const web = projectOf("WEB", "w");
const todo = stateOf(web, "Todo", "unstarted", 1, { id: "one" });
const given = {
  buttonVariant: "border-with-text",
  buttonContainerClassName: "caller-button",
  className: "caller-place",
  onChange: none,
  onClose: none,
  placement: "top-end",
  tabIndex: 3,
} as const;
type Reading = { disabled?: boolean; isInitializing?: boolean; readStatus?: ReactNode };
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
  { of: "priority", isRead: false, draw: (reading) => <PriorityDropdown {...given} {...reading} value="none" /> },
  {
    of: "project",
    isRead: false,
    draw: (reading) => (
      <ProjectDropdownBase
        {...given}
        {...reading}
        getProjectById={none}
        projectIds={[]}
        multiple={false}
        value={null}
      />
    ),
  },
];
const button = () => all("button", host)[0] as HTMLButtonElement;
/** Shows the dropdown, and opens its list. */
async function open(dropdown: ReactNode) {
  await tab.show(dropdown);
  await press(button());
}
const search = () => document.querySelector<HTMLInputElement>('[role="combobox"]');
/** What the open list says in place of options. */
const said = () => document.querySelector('[role="listbox"]')?.textContent;

it.each(dropdowns)("the $of's list stands and opens as every property's", async ({ draw }) => {
  await open(draw());
  expect([button().tabIndex, button().matches(".caller-button"), !!button().closest(".caller-place")]).toEqual([
    3,
    true,
    true,
  ]);
  expect(document.querySelector("[data-popper-placement]")?.getAttribute("data-popper-placement")).toBe("top-end");
  expect(search()?.placeholder).toBe("common.search.label");
  await type(search(), "zzz");
  expect([names("option"), said()]).toEqual([[], "no_matching_results"]);
  await escape();
  expect(search()).toBeNull();
});

it.each(dropdowns)("the $of's list, out of use, does not open", async ({ draw }) => {
  await tab.show(draw({ disabled: true }));
  expect(button().disabled).toBe(true);
  button().click();
  expect(search()).toBeNull();
});

it.each(dropdowns.filter(({ isRead }) => isRead))(
  "the $of's list waits for what it offers, and says why it has none",
  async ({ draw }) => {
    await open(draw());
    expect(all("option")).toHaveLength(1);
    // it stays open, drawn again
    await tab.show(draw({ isInitializing: true }));
    expect([all("option"), said()]).toEqual([[], "common.loading"]);
    await tab.show(draw({ readStatus: "Could not be read" }));
    expect([all("option"), said()]).toEqual([[], "Could not be read"]);
  }
);
