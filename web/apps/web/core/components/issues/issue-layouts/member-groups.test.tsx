// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A project's page grouped by people, by assignee or by creator, shows every work item nerve answers, whatever has
// become of the person: one who left the project, its guest, one no profile names. nerve assigns none of them a work
// item anew, so their group takes none from another and offers no new one; those they have reorder in it and leave it.
// It goes with the last of them, as does the group of a label or a state deleted since: a group the project does not
// list is on the page for its work items alone.
// Hosts, cards, the drag and its hook, stores and HTTP are real.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Issue, IssueListPage } from "@nerve/api-client";
import { draw, host, takeDown } from "@/lib/fake-dom";
import { answered, json, noContent } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { loadLabels, loadStates } from "@/store/fake-project-lists";
import { sent } from "@/store/fake-queue";
import { issueDetailOf, listIssue } from "@/store/issue/fake-issues";
import { issueStoreTab, wholeView } from "@/store/issue/fake-issue-tab";
import { loadWorkspaceMembers, membershipOf } from "@/store/member/workspace/fake-members";
import { labelOf, loadProjectMembers, projectMemberOf, stateOf } from "@/store/project/fake-projects";
import { getIssueBlockId } from "./utils";
import { dragIssue, groupAt, groupsShown } from "./fake-issue-drag";
import { GroupedPage, type Shown } from "./fake-grouped-page";

vi.mock("react-router", async (original) => ({
  ...(await original<typeof import("react-router")>()),
  useParams: () => ({ workspaceSlug: "ws", projectId: "A" }),
}));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  // Ann is the project's member and Gil its guest; Leo left it, a member of the workspace still; nothing names u-Gone.
  const profiles = ["Ann", "Gil", "Leo"].map((name) => membershipOf(name, {}, "ws"));
  await loadWorkspaceMembers(tab.nerve, tab.app.memberRoot, tab.workspace, profiles);
  const members = [projectMemberOf(tab.project, "Ann"), projectMemberOf(tab.project, "Gil", 5)];
  await loadProjectMembers(tab.nerve, tab.app.memberRoot, "A", members);
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});

const group = (key: string, data: Issue[]) => ({ key, total: data.length, data, next_cursor: null });
/** A column of a board's lanes, no work item in two of its cells. */
const columnOf = (key: string, cells: ReturnType<typeof group>[]) => ({
  key,
  total: cells.flatMap(({ data }) => data).length,
  subgroups: cells,
});
async function list(query: Record<string, string>, page: IssueListPage) {
  await answered(
    tab.nerve,
    () =>
      tab.app.issue.projectIssues.fetchIssues("ws", "A", {
        limit: 10,
        query: { order_by: "sort_order", ...query },
      }),
    ["GET", "/api/v0/projects/A/issues"],
    page,
    "the grouped list"
  );
  tab.nerve.calls.length = 0;
}
type People = "assignees" | "created_by";
/** Each person's one work item, grouped by whom it is assigned to or was created by. */
const work = (grouping: People) => {
  const field = (id: string) => (grouping === "assignees" ? { assignee_ids: [id] } : { created_by_id: id });
  const groups = ["Ann", "Gil", "Gone", "Leo"].map((name, index) =>
    group(`u-${name}`, [listIssue(`${name}'s work`, 1000 * (index + 1), field(`u-${name}`))])
  );
  return list({ group_by: grouping === "assignees" ? "assignee_id" : "created_by_id" }, { total: 4, groups });
};

const show = (shown: Shown) => draw(<GroupedPage app={tab.app} takesNew {...shown} />);

/** The work items each group shows, by its key, in the page's order; a cell's by its column's and its lane's. */
const rows = async () =>
  (await groupsShown()).map(({ element, column, lane }) => [
    [column, lane].filter(Boolean).join(" "),
    [...element.querySelectorAll<HTMLElement>("[data-issue-id]")].map((row) => row.dataset.issueId),
  ]);
/** The names on the groups' headers, a list's and a board's alike. */
const names = () =>
  [...host.querySelectorAll(".line-clamp-1.inline-block.truncate.font-medium")].map(
    (name) => name.firstChild!.nodeValue
  );
/** The names on the headers of a board's lanes. */
const lanes = () => [...host.querySelectorAll("button[aria-expanded] .line-clamp-1")].map((name) => name.textContent);
const layouts = ["list", "board"] as const;

it.each(layouts)(
  "shows the %s's work items by assignee, whoever has left the project or is its guest",
  async (layout) => {
    await work("assignees");
    await show({ layout, grouping: "assignees" });
    expect(names()).toEqual(["Ann", "Gil", "—", "Leo", "common.none"]);
    expect(await rows()).toEqual([
      ["u-Ann", ["Ann's work"]],
      ["u-Gil", ["Gil's work"]],
      ["u-Gone", ["Gone's work"]],
      ["u-Leo", ["Leo's work"]],
      ["none", []],
    ]);
  }
);

it.each(layouts)("shows the %s's work items by creator, a guest's from the intake too", async (layout) => {
  await work("created_by");
  await show({ layout, grouping: "created_by" });
  expect(names()).toEqual(["Ann", "Gil", "—", "Leo"]);
  expect(await rows()).toEqual([
    ["u-Ann", ["Ann's work"]],
    ["u-Gil", ["Gil's work"]],
    ["u-Gone", ["Gone's work"]],
    ["u-Leo", ["Leo's work"]],
  ]);
});

/** One work item assigned to Leo, who left, and created by Gil, the guest: a board's cell of neither a member's. */
const cell = () =>
  list(
    { group_by: "assignee_id", sub_group_by: "created_by_id" },
    {
      total: 1,
      groups: [
        {
          key: "u-Leo",
          total: 1,
          subgroups: [group("u-Gil", [listIssue("x", 1000, { assignee_ids: ["u-Leo"], created_by_id: "u-Gil" })])],
        },
      ],
      subgroup_totals: [{ key: "u-Gil", total: 1 }],
    }
  );
it("shows a board's cell whose column and whose lane are of people who are no members", async () => {
  await cell();
  await show({ layout: "lanes", grouping: "assignees", lanes: "created_by" });
  expect(names()).toEqual(["Ann", "Leo", "common.none"]);
  expect(lanes()).toEqual(["Ann", "Gil"]);
  expect((await rows()).filter(([, ids]) => ids!.length > 0)).toEqual([["u-Leo u-Gil", ["x"]]]);
});

const refused = [{ type: "warning", title: "common.warning", message: "issue.unassignable" }];
it.each(layouts.flatMap((layout) => ["u-Leo", "u-Gil"].map((key) => ({ layout, key }))))(
  "sends no drop on $key's group in the $layout, and says whom work items can be assigned to",
  async ({ layout, key }) => {
    await work("assignees");
    await show({ layout, grouping: "assignees" });
    await dragIssue("Ann's work", ["u-Ann"], [key]);
    expect(tab.nerve.calls).toEqual([]);
    expect(toasts).toEqual(refused);
  }
);

it("sends no drop into a board's lane of a person who is no member, and says so", async () => {
  const x = listIssue("x", 1000, { assignee_ids: ["u-Ann"] });
  const y = listIssue("y", 2000, { assignee_ids: ["u-Leo"] });
  await list(
    { group_by: "priority", sub_group_by: "assignee_id" },
    {
      total: 2,
      groups: [{ key: "none", total: 2, subgroups: [group("u-Ann", [x]), group("u-Leo", [y])] }],
      subgroup_totals: [
        { key: "u-Ann", total: 1 },
        { key: "u-Leo", total: 1 },
      ],
    }
  );
  await show({ layout: "lanes", grouping: "priority", lanes: "assignees" });
  await dragIssue("x", ["none", "u-Ann"], ["none", "u-Leo"]);
  expect(tab.nerve.calls).toEqual([]);
  expect(toasts).toEqual(refused);
});

it.each([
  { layout: "list", lane: undefined, shown: 4 },
  { layout: "board", lane: undefined, shown: 2 },
  { layout: "lanes", lane: "none", shown: 2 },
] as const)("gives a work item a place of its own in each of its groups in the $layout", async (one) => {
  const { layout, lane, shown } = one;
  const both = { assignee_ids: ["u-Ann", "u-Gil"] };
  const [x, y] = [
    listIssue("x", 1000, { ...both, sub_issues_count: 1 }),
    listIssue("y", 2000, { ...both, parent_id: "x" }),
  ];
  await (lane
    ? list(
        { group_by: "assignee_id", sub_group_by: "priority" },
        {
          total: 2,
          groups: [columnOf("u-Ann", [group(lane, [x, y])]), columnOf("u-Gil", [group(lane, [x, y])])],
          subgroup_totals: [{ key: lane, total: 2 }],
        }
      )
    : list({ group_by: "assignee_id" }, { total: 2, groups: [group("u-Ann", [x, y]), group("u-Gil", [x, y])] }));
  await show({ layout, grouping: "assignees", ...(lane && { lanes: "priority" }) });
  // open in both groups, the list has y under x too
  tab.nerve.respond = (call) => call.answer(json(200, { data: [y] }));
  await act(async () => {
    host
      .querySelectorAll<HTMLElement>('button[aria-label="common.sub_work_items"]')
      .forEach((button) => button.click());
    await vi.advanceTimersByTimeAsync(10);
  });
  expect(host.querySelectorAll('[data-issue-id="y"]')).toHaveLength(shown);
  const ids = [...document.querySelectorAll("[id]")].map(({ id }) => id);
  expect(ids.filter((id, at) => ids.indexOf(id) !== at)).toEqual([]);
  const [ann, gil] = [await groupAt("u-Ann", lane), await groupAt("u-Gil", lane)];
  for (const [key, place] of [
    ["u-Ann", ann],
    ["u-Gil", gil],
  ] as const) {
    const row = document.getElementById(getIssueBlockId("y", key, lane));
    expect(place.contains(row), `y's place in ${key}`).toBe(true);
    expect(place!.parentElement!.closest('[id^="issue_"]'), "under no other work item").toBeNull();
  }
});

// It is theirs already: the drag takes it from the member alone, and nerve checks only who is assigned anew.
it.each(layouts)(
  "lets a work item a member shares with a former one be dragged into their group in the %s",
  async (layout) => {
    const x = listIssue("x", 1000, { assignee_ids: ["u-Ann", "u-Leo"] });
    await list({ group_by: "assignee_id" }, { total: 1, groups: [group("u-Ann", [x]), group("u-Leo", [x])] });
    await show({ layout, grouping: "assignees" });
    await dragIssue("x", ["u-Ann"], ["u-Leo"]);
    expect(toasts).toEqual([]);
    expect(tab.nerve.calls.map(({ body }) => body)).toEqual([
      { remove_assignee_ids: ["u-Ann"], add_assignee_ids: ["u-Leo"], sort_order: 65535 },
    ]);
  }
);

it("lets it be dragged into their lane of a board too", async () => {
  const x = listIssue("x", 1000, { assignee_ids: ["u-Ann", "u-Leo"] });
  await list(
    { group_by: "priority", sub_group_by: "assignee_id" },
    {
      total: 1,
      groups: [{ key: "none", total: 1, subgroups: [group("u-Ann", [x]), group("u-Leo", [x])] }],
      subgroup_totals: [
        { key: "u-Ann", total: 1 },
        { key: "u-Leo", total: 1 },
      ],
    }
  );
  await show({ layout: "lanes", grouping: "priority", lanes: "assignees" });
  await dragIssue("x", ["none", "u-Ann"], ["none", "u-Leo"]);
  expect(toasts).toEqual([]);
  expect(tab.nerve.calls.map(({ body }) => body)).toEqual([
    { remove_assignee_ids: ["u-Ann"], add_assignee_ids: ["u-Leo"], sort_order: 65535 },
  ]);
});

describe.each(layouts)("a former member's group in the %s", (layout) => {
  it.each([
    { to: "u-Leo", what: "reorders its work items", sends: { sort_order: 65555 } },
    {
      to: "u-Ann",
      what: "hands them to a member",
      sends: { remove_assignee_ids: ["u-Leo"], add_assignee_ids: ["u-Ann"], sort_order: 65535 },
    },
  ])("$what by drag", async ({ to, sends }) => {
    const leos = ["x", "y"].map((id, at) => listIssue(id, 10 * (at + 1), { assignee_ids: ["u-Leo"] }));
    await list({ group_by: "assignee_id" }, { total: 2, groups: [group("u-Leo", leos)] });
    await show({ layout, grouping: "assignees" });
    await dragIssue("x", ["u-Leo"], [to]);
    expect(tab.nerve.calls.map(({ method, path, body }) => ({ method, path, body }))).toEqual([
      { method: "PATCH", path: "/api/v0/issues/x", body: sends },
    ]);
    expect(toasts).toEqual([]);
  });
});

it.each(layouts)("offers no new work item in the %s's group of a person who is no member", async (layout) => {
  await work("assignees");
  await show({ layout, grouping: "assignees" });
  const headers = [...host.querySelectorAll("button[aria-label^='create_work_item']")];
  expect(headers.map((button) => button.getAttribute("aria-label"))).toEqual([
    "create_work_item: Ann",
    "create_work_item: common.none",
  ]);
  const quickAdds = [...host.querySelectorAll("button")].filter((button) => button.textContent === "issue.new");
  // An empty list group shows no rows and no quick add; a board's column does.
  expect(quickAdds).toHaveLength(layout === "list" ? 1 : 2);
});

/** nerve makes the one change out, a drag's: the work item as its fields leave it. */
const confirm = (id: string, fields: Partial<Issue>) =>
  act(async () => {
    expect(tab.nerve.calls.map(({ method, path }) => [method, path])).toEqual([["PATCH", `/api/v0/issues/${id}`]]);
    tab.nerve.calls[0]!.answer(json(200, { ...issueDetailOf(id), updated_at: "2026-10-29T00:00:00Z", ...fields }));
    await vi.advanceTimersByTimeAsync(100);
    tab.nerve.calls.length = 0;
  });
/** The groups that offer a new work item, by the names their buttons say. */
const offers = () =>
  [...host.querySelectorAll("button[aria-label^='create_work_item: ']")].map((button) =>
    button.getAttribute("aria-label")!.replace("create_work_item: ", "")
  );

it.each(layouts)("takes a deleted label's group away from the %s with the read after it", async (layout) => {
  const [bug, ui] = [labelOf(tab.project, "Bug", 1), labelOf(tab.project, "UI", 2)];
  await loadLabels(tab.nerve, tab.app.label, [bug, ui], tab.project);
  const x = listIssue("x", 1000, { label_ids: [bug.id] });
  const y = listIssue("y", 2000, { label_ids: [ui.id] });
  await list({ group_by: "label_id" }, { total: 2, groups: [group(bug.id, [x]), group(ui.id, [y])] });
  await show({ layout, grouping: "labels" });
  expect(names()).toEqual(["Bug", "UI", "common.none"]);

  // in the project's settings, and back: nerve took the label off its work items
  await act(async () => {
    const deletion = () => tab.app.label.deleteLabel(ui.id);
    await sent(tab.nerve, deletion, ["DELETE", `/api/v0/labels/${ui.id}`], noContent());
    const unlabelled = group("none", [{ ...y, label_ids: [] }]);
    await list({ group_by: "label_id" }, { total: 2, groups: [group(bug.id, [x]), unlabelled] });
  });
  expect(names()).toEqual(["Bug", "common.none"]);
  expect(offers()).toEqual(["Bug", "common.none"]);
});

it("takes the board's column of a state away once it is deleted, its last card dragged to another before", async () => {
  const [todo, qa] = [stateOf(tab.project, "Todo", "unstarted", 1), stateOf(tab.project, "QA", "started", 2)];
  await loadStates(tab.nerve, tab.app.state, [todo, qa], tab.project);
  const x = listIssue("x", 1000, { state_id: todo.id });
  const y = listIssue("y", 2000, { state_id: qa.id });
  await list({ group_by: "state_id" }, { total: 2, groups: [group(todo.id, [x]), group(qa.id, [y])] });
  await show({ layout: "board", grouping: "state" });
  await dragIssue("y", [qa.id], [todo.id]);
  await confirm("y", { state_id: todo.id, sort_order: 66535 });
  // the project's own column stays, empty
  expect(await rows()).toEqual([
    [todo.id, ["x", "y"]],
    [qa.id, []],
  ]);

  await act(async () => {
    const deletion = () => tab.app.state.deleteState(qa.id);
    await sent(tab.nerve, deletion, ["DELETE", `/api/v0/states/${qa.id}`], noContent());
  });
  expect(names()).toEqual(["Todo"]);
  expect(offers()).toEqual(["Todo"]);
});

it.each(layouts)("takes a former member's group away from the %s with the last of their work items", async (layout) => {
  const leos = ["x", "y"].map((id, at) => listIssue(id, 10 * (at + 1), { assignee_ids: ["u-Leo"] }));
  await list({ group_by: "assignee_id" }, { total: 2, groups: [group("u-Leo", leos)] });
  await show({ layout, grouping: "assignees" });
  await dragIssue("x", ["u-Leo"], ["u-Ann"]);
  await confirm("x", { assignee_ids: ["u-Ann"], sort_order: 65535 });
  expect(names()).toEqual(["Ann", "Leo", "common.none"]);
  await dragIssue("y", ["u-Leo"], ["u-Ann"]);
  await confirm("y", { assignee_ids: ["u-Ann"], sort_order: 131070 });
  expect(names()).toEqual(["Ann", "common.none"]);
});

it("takes a former member's lane away from the board with the last of their work items", async () => {
  const x = listIssue("x", 1000, { assignee_ids: ["u-Leo"] });
  await list(
    { group_by: "priority", sub_group_by: "assignee_id" },
    {
      total: 1,
      groups: [{ key: "none", total: 1, subgroups: [group("u-Leo", [x])] }],
      subgroup_totals: [{ key: "u-Leo", total: 1 }],
    }
  );
  await show({ layout: "lanes", grouping: "priority", lanes: "assignees" });
  expect(lanes()).toEqual(["Ann", "Leo", "common.none"]);
  await dragIssue("x", ["none", "u-Leo"], ["none", "u-Ann"]);
  await confirm("x", { assignee_ids: ["u-Ann"], sort_order: 65535 });
  expect(lanes()).toEqual(["Ann", "common.none"]);
});

describe("a work item that came back to a board of lanes", () => {
  /** The page held y archived; a read of it brings it restored, and the page reads anew the whole board, now of these. */
  async function restored(y: Issue, columns: ReturnType<typeof columnOf>[], subgroup_totals: Record<string, number>) {
    const { issue: issues } = tab.app;
    await act(async () => {
      issues.issues.acceptRead({ ...y, archived_at: "2026-10-28T00:00:00Z" }, issues.captureRead());
      issues.issues.acceptRead({ ...y, updated_at: "2026-10-30T00:00:00Z" }, issues.captureRead());
      await answered(
        tab.nerve,
        () => wholeView(issues.projectIssues.currentList!).refreshStale(),
        ["GET", "/api/v0/projects/A/issues"],
        {
          total: columns.reduce((sum, { total }) => sum + total, 0),
          groups: columns,
          subgroup_totals: Object.entries(subgroup_totals).map(([key, total]) => ({ key, total })),
        },
        "the board"
      );
    });
    expect(tab.nerve.calls.map(({ query }) => query.group_key)).toEqual([undefined]);
    tab.nerve.calls.length = 0;
  }

  it("is shown in a former member's column, gone with their last work item before", async () => {
    const a = listIssue("a", 1000, { assignee_ids: ["u-Ann"] });
    const x = listIssue("x", 2000, { assignee_ids: ["u-Leo"] });
    await list(
      { group_by: "assignee_id", sub_group_by: "priority" },
      {
        total: 2,
        groups: [columnOf("u-Ann", [group("none", [a])]), columnOf("u-Leo", [group("none", [x])])],
        subgroup_totals: [{ key: "none", total: 2 }],
      }
    );
    await show({ layout: "lanes", grouping: "assignees", lanes: "priority" });
    await dragIssue("x", ["u-Leo", "none"], ["u-Ann", "none"]);
    const moved = { ...x, assignee_ids: ["u-Ann"], sort_order: 66535 };
    await confirm("x", { assignee_ids: moved.assignee_ids, sort_order: moved.sort_order });
    expect(names()).toEqual(["Ann", "common.none"]);

    const y = listIssue("y", 3000, { assignee_ids: ["u-Leo"] });
    await restored(y, [columnOf("u-Ann", [group("none", [a, moved])]), columnOf("u-Leo", [group("none", [y])])], {
      none: 3,
    });
    expect(names()).toEqual(["Ann", "Leo", "common.none"]);
    expect(await rows()).toContainEqual(["u-Leo none", ["y"]]);
  });

  it("is shown with the empty groups hidden too", async () => {
    const w = listIssue("w", 1000, { assignee_ids: ["u-Ann"], priority: "high" });
    const x = listIssue("x", 2000, { assignee_ids: ["u-Ann"], priority: "none" });
    const z = listIssue("z", 3000, { assignee_ids: ["u-Leo"], priority: "none" });
    await list(
      { group_by: "priority", sub_group_by: "assignee_id" },
      {
        total: 3,
        groups: [columnOf("high", [group("u-Ann", [w])]), columnOf("none", [group("u-Ann", [x]), group("u-Leo", [z])])],
        subgroup_totals: [
          { key: "u-Ann", total: 2 },
          { key: "u-Leo", total: 1 },
        ],
      }
    );
    await show({ layout: "lanes", grouping: "priority", lanes: "assignees", hidesEmpty: true });
    await dragIssue("z", ["none", "u-Leo"], ["none", "u-Ann"]);
    const moved = { ...z, assignee_ids: ["u-Ann"], sort_order: 67535 };
    await confirm("z", { assignee_ids: moved.assignee_ids, priority: "none", sort_order: moved.sort_order });
    expect(lanes()).toEqual(["Ann"]);

    const y = listIssue("y", 4000, { assignee_ids: ["u-Leo"], priority: "none" });
    const none = columnOf("none", [group("u-Ann", [x, moved]), group("u-Leo", [y])]);
    await restored(y, [columnOf("high", [group("u-Ann", [w])]), none], { "u-Ann": 3, "u-Leo": 1 });
    expect(lanes()).toEqual(["Ann", "Leo"]);
    expect(await rows()).toContainEqual(["none u-Leo", ["y"]]);

    // the others leave its column
    await dragIssue("x", ["none", "u-Ann"], ["high", "u-Ann"]);
    await confirm("x", { assignee_ids: ["u-Ann"], priority: "high", sort_order: 66535 });
    await dragIssue("z", ["none", "u-Ann"], ["high", "u-Ann"]);
    await confirm("z", {
      assignee_ids: ["u-Ann"],
      priority: "high",
      sort_order: 68535,
      updated_at: "2026-10-31T00:00:00Z",
    });
    expect(names()).toEqual(["high", "none"]);
    expect(await rows()).toContainEqual(["none u-Leo", ["y"]]);
  });
});
