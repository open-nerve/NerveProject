/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { TRenderQuickActions } from "../list/list-view-types";
import { MemoryRouter } from "react-router";
import { observer } from "mobx-react";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { EIssuesStoreType } from "@nerve/types";
import type { TIssueGroupByOptions } from "@nerve/types";
import { useIssueListRefresh, IssueListRetry } from "@/hooks/use-issue-list-refresh";
import type { Issue } from "@nerve/api-client";
import { StoreContext } from "@/hooks/store/store-context";
import { answered } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { listIssue } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { stateOf } from "@/store/project/fake-projects";
import { useGroupIssuesDragNDrop } from "@/components/issues/issue-layouts/use-group-dragndrop";
import { FakeRows } from "../fake-row-capabilities";
import { KanBan } from "./default";
import { KanBanSwimLanes } from "./swimlanes";
import { cardOf } from "../fake-issue-drag";
import { draw, host, takeDown } from "@/lib/fake-dom";
import { dragBy } from "@/lib/fake-drag";

vi.mock("react-router", async (original) => ({
  ...(await original<typeof import("react-router")>()),
  useParams: () => ({ workspaceSlug: "ws", projectId: "A" }),
}));
export let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let quickActions: TRenderQuickActions;
let groupBy: TIssueGroupByOptions;
let subgroupBy: TIssueGroupByOptions | undefined;
export const first = listIssue("first", 1000, { state_id: "todo" });
export const a = listIssue("a", 2000, { state_id: "done" });
export const b = listIssue("b", 3000, { state_id: "done" });
export const c = listIssue("c", 4000, { state_id: "done" });
beforeEach(async () => {
  vi.useFakeTimers();
  quickActions = () => null;
  groupBy = "state";
  subgroupBy = undefined;
  tab = await issueStoreTab();
  await answered(
    tab.nerve,
    () => tab.app.state.fetchProjectStates("A"),
    ["GET", "/api/v0/projects/A/states"],
    {
      data: [
        stateOf(tab.project, "Todo", "unstarted", 1, { id: "todo" }),
        stateOf(tab.project, "Done", "completed", 2, { id: "done" }),
      ],
    },
    "states"
  );
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});
const Host = observer(function Host() {
  const issues = tab.app.issue.projectIssues;
  const onDrop = useGroupIssuesDragNDrop(EIssuesStoreType.PROJECT, "sort_order", groupBy, subgroupBy);
  const refresh = useIssueListRefresh(issues.currentList, []);
  const Component = subgroupBy ? KanBanSwimLanes : KanBan;
  return (
    <>
      <IssueListRetry {...refresh} />
      <FakeRows quickActions={quickActions}>
        <Component
          groups={issues.groups!}
          getGroupIssueCount={issues.getGroupIssueCount}
          group_by={groupBy}
          sub_group_by={subgroupBy}
          orderBy="sort_order"
          collapsedGroups={{ group_by: [], sub_group_by: [] }}
          handleCollapsedGroups={() => {}}
          loadMoreIssues={(group, subgroup) => {
            void issues.fetchNextIssues("ws", "A", group, subgroup).catch(() => {});
          }}
          enableQuickIssueCreate={false}
          showEmptyGroup
          disableIssueCreation
          handleOnDrop={onDrop}
        />
      </FakeRows>
    </>
  );
});
export async function mount(rows: Issue[] = [a, b, c], actions?: TRenderQuickActions) {
  if (actions) quickActions = actions;
  await answered(
    tab.nerve,
    () =>
      tab.app.issue.projectIssues.fetchIssues("ws", "A", {
        query: { order_by: "sort_order", group_by: "state_id" },
        limit: 3,
      }),
    ["GET", "/api/v0/projects/A/issues"],
    {
      total: rows.length + 1,
      groups: [
        { key: "todo", total: 1, data: [first], next_cursor: null },
        { key: "done", total: rows.length, data: rows, next_cursor: null },
      ],
    },
    "kanban"
  );
  await renderBoard();
  tab.nerve.calls.length = 0;
}
const column = (group: string) => host.querySelector(`[id^="${group}__"]`)!;
export function visible(group: string) {
  return [...column(group).querySelectorAll('a[id^="issue_"]')].map((el) => el.id.split("_")[1]);
}
/** Drags the card to the Done column, over the upper or lower half of the target's card if one is given, and drops it. */
export async function send(sourceId: string, targetId: string | undefined, below = false) {
  const drag = await dragBy(cardOf(sourceId));
  expect(drag, "the real card may be dragged").toBeDefined();
  const over = targetId ? cardOf(targetId) : column("done");
  expect(await drag!.over(over, below ? 0.9 : 0.1), "it is taken there").toBe(true);
  await drag!.drop();
  await until(() => tab.nerve.calls.some((call) => call.method === "PATCH"), "card PATCH");
  return tab.nerve.calls.find((call) => call.method === "PATCH")!;
}

export async function renderBoard() {
  await draw(
    <StoreContext.Provider value={tab.app}>
      <MemoryRouter>
        <Host />
      </MemoryRouter>
    </StoreContext.Provider>
  );
}
export function setGrouping(group: TIssueGroupByOptions, subgroup: TIssueGroupByOptions) {
  groupBy = group;
  subgroupBy = subgroup;
}
