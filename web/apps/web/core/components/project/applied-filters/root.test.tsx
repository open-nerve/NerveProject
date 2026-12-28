// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it, vi } from "vitest";
import { all, host, names, press } from "@/lib/fake-dom";
import { loadWorkspaceMembers, membershipOf } from "@/store/member/workspace/fake-members";
import { pageTab } from "@/store/fake-page-tab";
import { ProjectAppliedFiltersList } from "./root";

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));

it("the bar of the projects' filters applied names each filter in the page's language, and each button by what it removes", async () => {
  vi.useFakeTimers();
  const tab = await pageTab();
  await loadWorkspaceMembers(tab.nerve, tab.app.memberRoot, tab.acme, [membershipOf("bob")]);
  const clear = vi.fn();
  const remove = vi.fn();
  const removeDisplay = vi.fn();
  await tab.show(
    <ProjectAppliedFiltersList
      appliedFilters={{ access: ["2"], lead: ["u-bob"], members: ["u-bob"], created_at: ["today;custom;custom"] }}
      appliedDisplayFilters={["my_projects"]}
      handleClearAllFilters={clear}
      handleRemoveFilter={remove}
      handleRemoveDisplayFilter={removeDisplay}
      filteredProjects={1}
      totalProjects={2}
    />
  );
  const filters = [
    "workspace_projects.network.label",
    "lead",
    "common.members",
    "workspace_projects.sort.created_at",
    "common.projects",
  ];
  let from = 0;
  for (const filter of filters) {
    from = host.textContent!.indexOf(filter, from);
    expect(from, filter).not.toBe(-1);
  }
  // each value, then its filter; the projects shown; and the bar's clearing
  expect(names("button", host)).toEqual([
    "common.remove_item workspace_projects.network.public.title",
    "common.remove_item workspace_projects.network.label",
    "common.remove_item bob",
    "common.remove_item lead",
    "common.remove_item bob",
    "common.remove_item common.members",
    "common.remove_item common.today",
    "common.remove_item workspace_projects.sort.created_at",
    "common.remove_item workspace_projects.scope.my_projects",
    "common.clear_all",
  ]);
  for (const button of all("button", host)) {
    // oxlint-disable-next-line no-await-in-loop -- one after the other
    await press(button);
  }
  expect(remove.mock.calls).toEqual([
    ["access", "2"],
    ["access", null],
    ["lead", "u-bob"],
    ["lead", null],
    ["members", "u-bob"],
    ["members", null],
    ["created_at", "today;custom;custom"],
    ["created_at", null],
  ]);
  expect([removeDisplay.mock.calls, clear.mock.calls.length]).toEqual([[["my_projects"]], 1]);
});
