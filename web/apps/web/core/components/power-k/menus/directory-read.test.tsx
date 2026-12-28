// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The palette's pages that list what a project has, while the tab has not got it: each reads it itself, says that it
// does, or why nerve did not give it, and reads it again as the row under that is chosen, which a refusal has none of. The pages, their menus and the
// stores are real.
import { act } from "react";
import { Command } from "cmdk";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { draw, host, takeDown } from "@/lib/fake-dom";
import { json, problem } from "@/lib/auth/fake-nerve";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { loadWorkspaceMembers, membershipOf } from "@/store/member/workspace/fake-members";
import { labelOf, projectMemberOf, stateOf } from "@/store/project/fake-projects";
import { contextOf } from "@/lib/power-k/fake-power-k";
import {
  PowerKWorkItemAssigneesPage,
  PowerKWorkItemLabelsPage,
  PowerKWorkItemStatePage,
} from "../ui/pages/context-based/work-item/pages";

vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));
vi.mock("react-router", () => ({ useParams: () => ({ workspaceSlug: "ws", workItem: "A-1" }) }));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  // oxlint-disable-next-line no-extend-native -- jsdom has no scrolling, which cmdk asks of the item it selects.
  HTMLElement.prototype.scrollIntoView = vi.fn();
  tab = await issueStoreTab();
  await loadWorkspaceMembers(tab.nerve, tab.app.memberRoot, tab.workspace, [membershipOf("Ann", {}, "ws")]);
  tab.app.issue.issues.acceptRead({ ...issueDetailOf("x"), assignee_ids: [] }, tab.app.issue.captureRead());
  tab.nerve.calls.length = 0;
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

const PAGES = [
  ["states", PowerKWorkItemStatePage, () => [stateOf(tab.project, "Todo", "unstarted", 1, { id: "todo" })], "Todo"],
  ["labels", PowerKWorkItemLabelsPage, () => [labelOf(tab.project, "Bug", 1)], "Bug"],
  ["members", PowerKWorkItemAssigneesPage, () => [projectMemberOf(tab.project, "Ann")], "Ann"],
] as const;
type PageOf = (typeof PAGES)[number][1];
const show = (Page: PageOf) =>
  draw(
    <SWRConfig value={{ provider: () => new Map(), revalidateOnMount: true }}>
      <Command>
        <Command.List>
          <Page context={contextOf()} handleSelect={vi.fn()} />
        </Command.List>
      </Command>
    </SWRConfig>,
    tab.app
  );
const reads = (of: string) => tab.nerve.to(`/api/v0/projects/A/${of}`);
const said = (role: string) => host.querySelector(`[role="${role}"]`)?.textContent;
const rows = () => [...host.querySelectorAll<HTMLElement>('[role="option"]')];

it.each(PAGES)(
  "the project's %s: read as their page opens, and again once that failed",
  async (of, page, given, name) => {
    await show(page);
    expect(reads(of)).toHaveLength(1);
    expect(said("status")).toBe("common.loading");
    await act(async () => reads(of)[0]!.answer(problem(500, "internal")));
    expect(said("status")).toBeUndefined();
    expect(said("alert")).toBeTruthy();
    expect(rows().map((row) => row.textContent)).toEqual(["common.retry"]);
    await act(async () => rows()[0]!.click());
    expect(reads(of)).toHaveLength(2);
    expect(said("status")).toBe("common.loading");
    await act(async () => reads(of)[1]!.answer(json(200, { data: given() })));
    expect(rows().map((row) => row.textContent)).toEqual([expect.stringContaining(name)]);
    expect([said("status"), said("alert")]).toEqual([undefined, undefined]);
  }
);

it.each(PAGES)("the project's %s: why nerve refuses them, with no row that reads them again", async (of, page) => {
  await show(page);
  await act(async () => reads(of)[0]!.answer(problem(403, "forbidden")));
  expect([said("status"), said("alert"), rows()]).toEqual([undefined, "errors.forbidden", []]);
});

it("says that a project has no one to assign, once its members are read", async () => {
  await show(PowerKWorkItemAssigneesPage);
  await act(async () => reads("members")[0]!.answer(json(200, { data: [] })));
  expect(rows()).toEqual([]);
  expect(host.textContent).toBe("power_k.menus.no_members");
});
