/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, it, test } from "vitest";
import { issuePageOf, listContext, listGroup, listIssue, listRow, pageMeta } from "@/store/issue/fake-issues";
import { decodePage, mergePages, type PagedGroups } from "./paged-groups";
import { confirmGroups as confirmWithSources, type ConfirmedIssueChange } from "./paged-groups.changes";

// Hand-built initial fixtures represent source 0 held before dispatch; decoded
// partial/whole replies have positive identities and never inherit this permission.
const confirmGroups = (...args: Parameters<typeof confirmWithSources>) =>
  confirmWithSources(args[0], args[1], args[2], new Set([0]));

const afterTime = "2026-10-28T00:00:00.000001Z";
/**
 * A group that counts 5, as one of its work items is confirmed: whether it was in the group as the change was sent and
 * is in it now, whether the list held its row there, whether its new place is within what was read; and what the group
 * then counts, and whether it shows it, where there is more of it to read and where it was read to its end. The row
 * that was held goes before what the work item was, and a group read to its end holds all that it counts.
 */
const CASES = [
  { was: true, is: true, held: true, within: true, total: { more: 5, end: 5 }, shown: { more: true, end: true } },
  { was: true, is: true, held: true, within: false, total: { more: 5, end: 5 }, shown: { more: false, end: true } },
  { was: true, is: true, held: false, within: true, total: { more: 5, end: 6 }, shown: { more: true, end: true } },
  { was: true, is: true, held: false, within: false, total: { more: 5, end: 6 }, shown: { more: false, end: true } },
  { was: true, is: false, held: true, within: true, total: { more: 4, end: 4 }, shown: { more: false, end: false } },
  { was: true, is: false, held: true, within: false, total: { more: 4, end: 4 }, shown: { more: false, end: false } },
  { was: true, is: false, held: false, within: true, total: { more: 4, end: 5 }, shown: { more: false, end: false } },
  { was: true, is: false, held: false, within: false, total: { more: 4, end: 5 }, shown: { more: false, end: false } },
  { was: false, is: true, held: true, within: true, total: { more: 5, end: 5 }, shown: { more: true, end: true } },
  { was: false, is: true, held: true, within: false, total: { more: 5, end: 5 }, shown: { more: false, end: true } },
  { was: false, is: true, held: false, within: true, total: { more: 6, end: 6 }, shown: { more: true, end: true } },
  { was: false, is: true, held: false, within: false, total: { more: 6, end: 6 }, shown: { more: false, end: true } },
  { was: false, is: false, held: true, within: true, total: { more: 4, end: 4 }, shown: { more: false, end: false } },
  { was: false, is: false, held: true, within: false, total: { more: 4, end: 4 }, shown: { more: false, end: false } },
  { was: false, is: false, held: false, within: true, total: { more: 5, end: 5 }, shown: { more: false, end: false } },
  { was: false, is: false, held: false, within: false, total: { more: 5, end: 5 }, shown: { more: false, end: false } },
];
describe.each([
  ["of which there is more to read", "more"],
  ["read to its end", "end"],
] as const)("a group %s", (_, read) => {
  const cases = CASES.map((each) => {
    const { was, is, held, within, total, shown } = each;
    const item = `${was ? "was" : "was not"} in it and ${is ? "is" : "is not"} now, its row ${held ? "held" : "not held"}`;
    const counts = `counts ${total[read]} and ${shown[read] ? "shows" : "does not show"} a work item that ${item}`;
    return [`${counts}, its place ${within ? "within" : "past"} what was read`, each] as const;
  });
  it.each(cases)("%s", (_name, { was, is, held, within, total, shown }) => {
    const before = listIssue("x", 4, { state_id: was ? "A" : "B" });
    const after = listIssue("x", within ? 6 : 20, { state_id: is ? "A" : "B", updated_at: afterTime });
    const value: PagedGroups = {
      total: 9,
      groups: new Map([
        ["A", listGroup(5, held ? [listRow("x", 4)] : [], read === "end")],
        ["B", listGroup(4, [], false, 0)],
      ]),
    };
    const original = structuredClone(value);
    const result = confirmGroups(
      value,
      { id: "x", beforeSnapshot: { kind: "known", issue: before }, after },
      listContext({ group_by: "state_id" })
    );
    const rows = shown[read] ? [listRow("x", within ? 6 : 20, afterTime)] : [];
    expect(result).toMatchObject({
      value: {
        total: 9,
        groups: new Map([
          ["A", { ...original.groups.get("A")!, total: total[read], rows }],
          ["B", { ...original.groups.get("B")!, total: was === is ? 4 : was ? 5 : 3 }],
        ]),
      },
      verifyIds: [],
    });
    expect(value).toEqual(original);
  });
});

test("a new work item makes the group and the lane it is in, which nerve had left out as empty", () => {
  const after = listIssue("new", 30, { label_ids: ["L"], assignee_ids: ["U"] });
  const result = confirmGroups(
    { total: 0, groups: new Map(), subgroupTotals: new Map() },
    { id: "new", beforeSnapshot: { kind: "absent" }, after },
    listContext({ group_by: "label_id", sub_group_by: "assignee_id" })
  );
  expect(result).toMatchObject({
    value: {
      total: 1,
      subgroupTotals: new Map([["U", 1]]),
      groups: new Map([
        [
          "L",
          {
            total: 1,
            rows: [],
            nextCursor: null,
            boundary: null,
            cursorBoundary: null,
            stale: false,
            subgroups: new Map([
              [
                "U",
                {
                  total: 1,
                  rows: [listRow("new", 30)],
                  nextCursor: null,
                  boundary: null,
                  cursorBoundary: null,
                  stale: false,
                },
              ],
            ]),
          },
        ],
      ]),
    },
    verifyIds: [],
  });
});

test("a work item in several groups and lanes is counted in and out of each group, lane and cell by itself", () => {
  const context = listContext({ group_by: "label_id", sub_group_by: "assignee_id" });
  const before = listIssue("x", 4, { label_ids: ["L", "M"], assignee_ids: ["U", "V"] });
  const after = { ...before, label_ids: ["M", "N"], assignee_ids: ["V"], updated_at: afterTime };
  const value: PagedGroups = {
    total: 9,
    subgroupTotals: new Map([
      ["U", 6],
      ["V", 7],
    ]),
    groups: new Map(
      ["L", "M", "N"].map((key) => [
        key,
        {
          ...listGroup(key === "N" ? 3 : 5),
          subgroups: new Map([
            ["U", listGroup(2)],
            ["V", listGroup(3)],
          ]),
        },
      ])
    ),
  };
  const result = confirmGroups(
    value,
    { id: "x", beforeSnapshot: { kind: "known", issue: before }, after },
    context
  ).value;
  expect(result.total).toBe(9);
  expect(result.subgroupTotals).toEqual(
    new Map([
      ["U", 5],
      ["V", 7],
    ])
  );
  expect(
    [...result.groups].map(([key, group]) => [
      key,
      group.total,
      [...group.subgroups!].map(([sub, cell]) => [sub, cell.total, cell.rows]),
    ])
  ).toEqual([
    [
      "L",
      4,
      [
        ["U", 1, []],
        ["V", 2, []],
      ],
    ],
    [
      "M",
      5,
      [
        ["U", 1, []],
        ["V", 3, [listRow("x", 4, afterTime)]],
      ],
    ],
    [
      "N",
      4,
      [
        ["U", 2, []],
        ["V", 4, [listRow("x", 4, afterTime)]],
      ],
    ],
  ]);
});

test.each([
  ["archived", false],
  ["taken out of the archive", true],
])("a work item %s leaves the list it was in, the open ones' or the archive's, and joins the other", (_, archived) => {
  const before = listIssue("x", 4, { archived_at: archived ? afterTime : null });
  const after = { ...before, archived_at: archived ? null : afterTime, updated_at: afterTime };
  for (const queryArchived of [false, true]) {
    const belonged = archived === queryArchived;
    const value: PagedGroups = { total: 5, groups: new Map([["", listGroup(5, belonged ? [listRow("x", 4)] : [])]]) };
    const result = confirmGroups(
      value,
      { id: "x", beforeSnapshot: { kind: "known", issue: before }, after },
      listContext({ archived: queryArchived })
    ).value;
    expect(result.total).toBe(belonged ? 4 : 6);
    expect(result.groups.get("")).toEqual({
      ...value.groups.get("")!,
      total: belonged ? 4 : 6,
      rows: belonged ? [] : [listRow("x", 4, afterTime)],
    });
  }
});

test("a change whose version the list already holds is not counted again", () => {
  const after = listIssue("x", 4, { updated_at: afterTime });
  const value: PagedGroups = { total: 7, groups: new Map([["", listGroup(7, [listRow("x", 4, afterTime)])]]) };
  expect(confirmGroups(value, { id: "x", beforeSnapshot: { kind: "absent" }, after }, listContext())).toMatchObject({
    value,
    verifyIds: [],
  });
});

test("where nobody knows what a work item was, each group it may have been in is to be read again and none counted anew; where it is known, the groups it was never in stay as they are", () => {
  const value: PagedGroups = {
    total: 9,
    groups: new Map([
      ["A", listGroup(5)],
      ["B", listGroup(4)],
    ]),
  };
  const result = confirmGroups(
    value,
    { id: "x", beforeSnapshot: { kind: "unknown" }, after: listIssue("x", 4, { state_id: "B" }) },
    listContext({ group_by: "state_id" })
  ).value;
  expect(result.total).toBe(9);
  expect([...result.groups.values()].map((group) => [group.total, group.stale])).toEqual([
    [5, true],
    [4, true],
  ]);
  const known = confirmGroups(
    value,
    {
      id: "x",
      beforeSnapshot: { kind: "known", issue: listIssue("x", 4, { state_id: "A" }) },
      after: listIssue("x", 5, { state_id: "A", updated_at: afterTime }),
    },
    listContext({ group_by: "state_id" })
  ).value;
  expect(known.groups.get("B")).toEqual(value.groups.get("B"));
});

test.each([{ mention_id: ["me"] }, { subscriber_id: ["me"] }])(
  "a list asking for %j, which no field of a new work item tells of, is to be read again, its count as it was",
  (query) => {
    const value: PagedGroups = { total: 5, groups: new Map([["", listGroup(5)]]) };
    const result = confirmGroups(
      value,
      { id: "x", beforeSnapshot: { kind: "absent" }, after: listIssue("x", 4) },
      listContext(query)
    ).value;
    expect(result).toMatchObject({ ...value, groups: new Map([["", { ...value.groups.get("")!, stale: true }]]) });
  }
);

test("a work item dropped past what was read is shown there, and the next page still starts where nerve's last one ended", () => {
  const value: PagedGroups = { total: 5, groups: new Map([["", listGroup(5, [listRow("edge", 10)])]]) };
  const result = confirmGroups(
    value,
    { id: "x", beforeSnapshot: { kind: "absent" }, after: listIssue("x", 100), drop: { group: "", afterId: "edge" } },
    listContext()
  ).value;
  expect(result.groups.get("")).toEqual({
    ...value.groups.get("")!,
    total: 6,
    rows: [listRow("edge", 10), listRow("x", 100)],
    boundary: { id: "x", key: 100 },
  });
});

test("the last row read, moved further down, is shown no more, and what was read still ends where it did", () => {
  const before = listIssue("edge", 10);
  const value: PagedGroups = {
    total: 5,
    groups: new Map([["", listGroup(5, [listRow("a", 2), listRow("edge", 10)])]]),
  };
  const result = confirmGroups(
    value,
    {
      id: "edge",
      beforeSnapshot: { kind: "known", issue: before },
      after: { ...before, sort_order: 20, updated_at: afterTime },
    },
    listContext()
  ).value;
  expect(result.groups.get("")).toEqual({ ...value.groups.get("")!, rows: [listRow("a", 2)] });
});

test("a deletion, which has no version, takes the work item out once, however often it is confirmed", () => {
  const value: PagedGroups = { total: 1, groups: new Map([["", listGroup(1, [listRow("x", 4)], true)]]) };
  const change: ConfirmedIssueChange = {
    id: "x",
    beforeSnapshot: { kind: "known", issue: listIssue("x", 4) },
    after: null,
  };
  const once = confirmGroups(value, change, listContext()).value;
  expect(once).toMatchObject({ total: 0, groups: new Map([["", { ...value.groups.get("")!, total: 0, rows: [] }]]) });
  expect(confirmGroups(once, change, listContext()).value).toEqual(once);
});

test("a work item whose creator is gone is in the group of none, and is not one of the caller's own", () => {
  const after = listIssue("x", 4, { created_by_id: null });
  const created = confirmGroups(
    { total: 0, groups: new Map() },
    { id: "x", beforeSnapshot: { kind: "absent" }, after },
    listContext({ group_by: "created_by_id" })
  ).value;
  expect([...created.groups.keys()]).toEqual(["none"]);
  expect(created.total).toBe(1);
  expect(
    confirmGroups(
      { total: 0, groups: new Map() },
      { id: "x", beforeSnapshot: { kind: "absent" }, after },
      listContext({ created_by_id: ["me"] })
    ).value.total
  ).toBe(0);
});

test.each([
  [{ priority: ["high"] }, { priority: "high" }, true],
  [{ priority: ["high"] }, { priority: "none" }, false],
  [{ state_id: ["S"] }, { state_id: "S" }, true],
  [{ state_id: ["S"] }, { state_id: "T" }, false],
  [{ label_id: ["none", "L"] }, { label_ids: [] }, true],
  [{ label_id: ["L"] }, { label_ids: ["L", "M"] }, true],
  [{ label_id: ["L"] }, { label_ids: ["M"] }, false],
  [{ assignee_id: ["me"] }, { assignee_ids: ["actor"] }, true],
  [{ assignee_id: ["none"] }, { assignee_ids: [] }, true],
  [{ created_by_id: ["me"] }, { created_by_id: "actor" }, true],
  [{ sub_issue: false }, { parent_id: "parent" }, false],
  [
    { start_date: ["2026-10-01..", "..2026-10-31"], target_date: ["none"] },
    { start_date: "2026-10-10", target_date: null },
    true,
  ],
  [{ start_date: ["2026-10-01..", "..2026-10-31"] }, { start_date: "2026-11-01" }, false],
  [{ target_date: ["2026-10-10"] }, { target_date: null }, false],
  [{ target_date: ["2026-10-10"] }, { target_date: "2026-10-10" }, true],
] satisfies [
  import("@/lib/issue-list/queries").ProjectIssueQuery,
  Partial<import("@nerve/api-client").Issue>,
  boolean,
][])("a list asking for %j has a new work item of %j: %s", (query, fields, belongs) => {
  const value: PagedGroups = { total: 5, groups: new Map([["", listGroup(5)]]) };
  const result = confirmGroups(
    value,
    { id: "x", beforeSnapshot: { kind: "absent" }, after: listIssue("x", 4, fields) },
    listContext(query)
  ).value;
  expect(result.total).toBe(belongs ? 6 : 5);
  expect(result.groups.get("")?.stale).toBe(false);
  expect(result.groups.get("")?.rows).toEqual(belongs ? [listRow("x", 4)] : []);
});

test.each(["assigned", "created", "subscribed"] as const)(
  "a member's %s list has a new work item that its fields say is his, in its projects alone, and is to be read again where they do not say",
  (relation) => {
    const context: import("./paged-groups").ListContext = {
      ...listContext(),
      scope: "member",
      userID: "target",
      workspaceSlug: "ws",
      workspaceID: "id-ws",
      query: { relation, group_by: "project_id", order_by: "sort_order", project_id: ["A"] },
    };
    const value: PagedGroups = { total: 5, groups: new Map([["A", listGroup(5)]]) };
    const result = confirmGroups(
      value,
      {
        id: "x",
        beforeSnapshot: { kind: "absent" },
        after: listIssue("x", 4, { assignee_ids: ["target"], created_by_id: "target" }),
      },
      context
    ).value;
    expect(result.total).toBe(relation === "subscribed" ? 5 : 6);
    expect(result.groups.get("A")?.stale).toBe(relation === "subscribed");
    const excluded = confirmGroups(
      value,
      { id: "x", beforeSnapshot: { kind: "absent" }, after: listIssue("x", 4, { project_id: "B" }) },
      context
    ).value;
    expect(excluded).toMatchObject(value);
  }
);

test("a work item dropped past what was read of a day's lane is shown there, and counted in the lane, the day and the list", () => {
  const context = listContext({ group_by: "target_date", sub_group_by: "priority" });
  const value: PagedGroups = {
    total: 4,
    groups: new Map([
      ["2026-10-29", { ...listGroup(4), subgroups: new Map([["high", listGroup(4, [listRow("edge", 10)])]]) }],
    ]),
    subgroupTotals: new Map([["high", 4]]),
  };
  const result = confirmGroups(
    value,
    {
      id: "x",
      beforeSnapshot: { kind: "absent" },
      after: listIssue("x", 100, { target_date: "2026-10-29", priority: "high" }),
      drop: { group: "2026-10-29", subgroup: "high" },
    },
    context
  ).value;
  expect(result.total).toBe(5);
  expect(result.subgroupTotals).toEqual(new Map([["high", 5]]));
  expect(result.groups.get("2026-10-29")?.subgroups?.get("high")).toEqual({
    ...value.groups.get("2026-10-29")!.subgroups!.get("high")!,
    total: 5,
    rows: [listRow("edge", 10), listRow("x", 100)],
    boundary: { id: "x", key: 100 },
  });
});

test("a work item whose row nerve has given in its new group is still counted out of the old one, where it was past what was read", () => {
  const before = listIssue("x", 40, { state_id: "A" });
  const after = { ...before, state_id: "B", sort_order: 4, updated_at: afterTime };
  const value: PagedGroups = {
    total: 9,
    groups: new Map([
      ["A", listGroup(5)],
      ["B", listGroup(5, [listRow("x", 4, afterTime)])],
    ]),
  };
  const result = confirmGroups(
    value,
    { id: "x", beforeSnapshot: { kind: "known", issue: before }, after },
    listContext({ group_by: "state_id" })
  ).value;
  expect([result.groups.get("A")?.total, result.groups.get("B")?.total, result.total]).toEqual([4, 5, 9]);
});

test("a member's list has only the changes of its own workspace, the same user being a member of another", () => {
  const value: PagedGroups = { total: 5, groups: new Map([["", listGroup(5, [listRow("held", 2)])]]) };
  const issue = listIssue("x", 4, { assignee_ids: ["target"], workspace_id: "id-ws" });
  for (const workspaceID of ["id-ws", "other-ws"]) {
    const context = {
      ...listContext(),
      scope: "member" as const,
      workspaceSlug: workspaceID === "id-ws" ? "one" : "two",
      workspaceID,
      userID: "target",
      query: { relation: "assigned" as const, order_by: "sort_order" as const },
    };
    const result = confirmGroups(value, { id: "x", beforeSnapshot: { kind: "absent" }, after: issue }, context);
    if (workspaceID === "other-ws") {
      expect(result).toMatchObject({ value, verifyIds: [] });
      expect(
        confirmGroups(value, { id: "x", beforeSnapshot: { kind: "unknown" }, after: issue }, context)
      ).toMatchObject({
        value,
        verifyIds: [],
      });
    } else
      expect(result.value).toMatchObject({
        total: 6,
        groups: new Map([["", { ...value.groups.get("")!, total: 6, rows: [listRow("held", 2), listRow("x", 4)] }]]),
      });
  }
});

test.each([
  ["group", false],
  ["cell", true],
])(
  "a %s's page that already has a new work item answers for its own count alone: the others count it, once",
  (_, lane) => {
    const context = listContext(
      lane ? { group_by: "label_id", sub_group_by: "assignee_id" } : { group_by: "state_id" }
    );
    const issue = listIssue("x", 4, { state_id: "B", label_ids: ["L"], assignee_ids: ["U"], updated_at: afterTime });
    const value: PagedGroups = lane
      ? {
          total: 9,
          subgroupTotals: new Map([["U", 8]]),
          groups: new Map([["L", { ...listGroup(5), subgroups: new Map([["U", listGroup(4)]]) }]]),
        }
      : {
          total: 9,
          groups: new Map([
            ["A", listGroup(5)],
            ["B", listGroup(4)],
          ]),
        };
    const raw = decodePage(
      { ...issuePageOf([issue], "more"), total: 5 },
      pageMeta(lane ? { group: "L", subgroup: "U" } : { group: "B" }),
      context
    );
    const rawCopy = structuredClone(raw);
    const merged = mergePages(value, raw, context);
    expect(merged.total).toBe(9);
    const change: ConfirmedIssueChange = { id: "x", beforeSnapshot: { kind: "absent" }, after: issue };
    const confirmed = confirmGroups(merged, change, context);
    expect(confirmed.value.total).toBe(10);
    if (lane) {
      expect([
        confirmed.value.groups.get("L")?.total,
        confirmed.value.subgroupTotals?.get("U"),
        confirmed.value.groups.get("L")?.subgroups?.get("U")?.total,
      ]).toEqual([6, 9, 5]);
      expect(confirmed.value.groups.get("L")?.subgroups?.get("U")?.rows).toEqual([listRow("x", 4, afterTime)]);
    } else {
      expect([confirmed.value.groups.get("A")?.total, confirmed.value.groups.get("B")?.total]).toEqual([5, 5]);
      expect(confirmed.value.groups.get("B")?.rows).toEqual([listRow("x", 4, afterTime)]);
    }
    expect([...confirmed.value.groups.values()].every((group) => !group.stale)).toBe(true);
    expect(confirmGroups(confirmed.value, change, context)).toEqual(confirmed);
    expect(raw).toEqual(rawCopy);
  }
);

test.each([
  ["group", false],
  ["cell", true],
])(
  "a %s's page that a deleted work item is gone from answers for its own count alone: the others count it out, once",
  (_, lane) => {
    const context = listContext(
      lane ? { group_by: "label_id", sub_group_by: "assignee_id" } : { group_by: "state_id" }
    );
    const issue = listIssue("x", 4, { state_id: "B", label_ids: ["L"], assignee_ids: ["U"] });
    const cell = listGroup(1, [listRow("x", 4)], true);
    const value: PagedGroups = lane
      ? {
          total: 1,
          subgroupTotals: new Map([["U", 1]]),
          groups: new Map([["L", { ...listGroup(1, [], true), subgroups: new Map([["U", cell]]) }]]),
        }
      : { total: 1, groups: new Map([["B", cell]]) };
    const raw = decodePage(issuePageOf([]), pageMeta(lane ? { group: "L", subgroup: "U" } : { group: "B" }), context);
    const merged = mergePages(value, raw, context);
    expect(merged.total).toBe(1);
    const change: ConfirmedIssueChange = { id: "x", beforeSnapshot: { kind: "known", issue }, after: null };
    const confirmed = confirmGroups(merged, change, context);
    expect(confirmed.value.total).toBe(0);
    if (lane) {
      expect([
        confirmed.value.groups.get("L")?.total,
        confirmed.value.subgroupTotals?.get("U"),
        confirmed.value.groups.get("L")?.subgroups?.get("U")?.total,
      ]).toEqual([0, 0, 0]);
      expect(confirmed.value.groups.get("L")?.subgroups?.get("U")?.rows).toEqual([]);
    } else expect(confirmed.value.groups.get("B")?.total).toBe(0);
    expect([...confirmed.value.groups.values()].every((group) => !group.stale)).toBe(true);
    expect(confirmGroups(confirmed.value, change, context)).toEqual(confirmed);
  }
);

test.each([
  ["groups", false],
  ["groups and lanes", true],
])(
  "a read of the whole list in %s that already has a creation or a deletion in it answers for every count",
  (_, lane) => {
    const context = listContext(
      lane ? { group_by: "label_id", sub_group_by: "assignee_id" } : { group_by: "state_id" }
    );
    const issue = listIssue("x", 4, { state_id: "B", label_ids: ["L"], assignee_ids: ["U"], updated_at: afterTime });
    const raw = decodePage(
      lane
        ? {
            total: 10,
            groups: [{ key: "L", total: 6, subgroups: [{ key: "U", total: 5, data: [issue], next_cursor: "more" }] }],
            subgroup_totals: [{ key: "U", total: 9 }],
          }
        : {
            total: 10,
            groups: [
              { key: "A", total: 5, data: [], next_cursor: "more" },
              { key: "B", total: 5, data: [issue], next_cursor: "more" },
            ],
          },
      pageMeta(),
      context
    );
    expect(confirmGroups(raw, { id: "x", beforeSnapshot: { kind: "absent" }, after: issue }, context)).toMatchObject({
      value: raw,
      verifyIds: [],
    });
    const empty = decodePage({ total: 0, groups: [], ...(lane ? { subgroup_totals: [] } : {}) }, pageMeta(), context);
    const confirmed = confirmGroups(
      empty,
      { id: "x", beforeSnapshot: { kind: "known", issue }, after: null },
      context
    ).value;
    expect(confirmed.total).toBe(0);
    expect([...confirmed.groups.values()].every((group) => group.total === 0 && !group.stale)).toBe(true);
    if (lane) expect(confirmed.subgroupTotals?.get("U")).toBe(0);
  }
);

test("a group's page that does not reach a new work item's place does not tell whether it counts it: the group is to be read again, and the list counts it", () => {
  const context = listContext({ group_by: "state_id" });
  const value: PagedGroups = {
    total: 9,
    groups: new Map([
      ["A", listGroup(5)],
      ["B", listGroup(4)],
    ]),
  };
  const raw = decodePage(
    { ...issuePageOf([listIssue("tail", 10)], "more"), total: 5 },
    pageMeta({ group: "B" }),
    context
  );
  const result = confirmGroups(
    mergePages(value, raw, context),
    {
      id: "x",
      beforeSnapshot: { kind: "absent" },
      after: listIssue("x", 20, { state_id: "B", updated_at: afterTime }),
    },
    context
  );
  expect(result.value.total).toBe(10);
  expect(result.value.groups.get("B")?.total).toBe(5);
  expect(result.value.groups.get("B")?.stale).toBe(true);
  expect(result.value.groups.get("A")).toEqual(value.groups.get("A"));
  expect(result.verifyIds).toEqual([]);
});

test("each count of a work item in several groups and lanes goes by the page that brought it, through one change after another", () => {
  const context = listContext({ group_by: "label_id", sub_group_by: "assignee_id" });
  const issue = listIssue("x", 4, { label_ids: ["L", "M"], assignee_ids: ["U", "V"], updated_at: afterTime });
  const value: PagedGroups = {
    total: 9,
    subgroupTotals: new Map([
      ["U", 8],
      ["V", 7],
    ]),
    groups: new Map([
      [
        "L",
        {
          ...listGroup(5),
          subgroups: new Map([
            ["U", listGroup(4)],
            ["V", listGroup(3)],
          ]),
        },
      ],
      [
        "M",
        {
          ...listGroup(6),
          subgroups: new Map([
            ["U", listGroup(2)],
            ["V", listGroup(1)],
          ]),
        },
      ],
    ]),
  };
  const raw = decodePage(
    { ...issuePageOf([issue], "more"), total: 5 },
    pageMeta({ group: "L", subgroup: "U" }),
    context
  );
  const created = confirmGroups(
    mergePages(value, raw, context),
    { id: "x", beforeSnapshot: { kind: "absent" }, after: issue },
    context
  ).value;
  expect(created.total).toBe(10);
  expect(created.subgroupTotals).toEqual(
    new Map([
      ["U", 9],
      ["V", 8],
    ])
  );
  expect(
    [...created.groups.values()].map((group) => [group.total, [...group.subgroups!.values()].map((cell) => cell.total)])
  ).toEqual([
    [6, [5, 4]],
    [7, [3, 2]],
  ]);
  const after = { ...issue, label_ids: ["M"], assignee_ids: ["V"], updated_at: "2026-10-28T00:00:00.000002Z" };
  const change: ConfirmedIssueChange = { id: "x", beforeSnapshot: { kind: "known", issue }, after };
  const changed = confirmGroups(created, change, context);
  expect(changed.value.total).toBe(10);
  expect(changed.value.subgroupTotals).toEqual(
    new Map([
      ["U", 8],
      ["V", 8],
    ])
  );
  expect(
    [...changed.value.groups.values()].map((group) => [
      group.total,
      [...group.subgroups!.values()].map((cell) => cell.total),
    ])
  ).toEqual([
    [5, [4, 3]],
    [7, [2, 2]],
  ]);
  expect(changed.value.groups.get("L")?.subgroups?.get("U")?.rows).toEqual([]);
  expect(changed.value.groups.get("M")?.subgroups?.get("V")?.rows).toEqual([listRow("x", 4, after.updated_at)]);
  expect(confirmGroups(changed.value, change, context)).toEqual(changed);
  expect(
    [...changed.value.counterEvidence!.values()].map((source) =>
      [...source.confirmed.values()].map((fact) => fact.updatedAt)
    )
  ).toEqual(Array.from({ length: 9 }, () => [after.updated_at]));
});

test("a group's page that does not reach a moved work item's new place does not tell whether it counts it, though where it was is known: the group it left counts it out all the same", () => {
  const context = listContext({ group_by: "state_id" });
  const value: PagedGroups = {
    total: 9,
    groups: new Map([
      ["A", listGroup(5)],
      ["B", listGroup(4)],
    ]),
  };
  const raw = decodePage(
    { ...issuePageOf([listIssue("tail", 10)], "more"), total: 5 },
    pageMeta({ group: "B" }),
    context
  );
  const change: ConfirmedIssueChange = {
    id: "x",
    beforeSnapshot: { kind: "known", issue: listIssue("x", 4, { state_id: "A" }) },
    after: listIssue("x", 20, { state_id: "B", updated_at: afterTime }),
  };
  const result = confirmGroups(mergePages(value, raw, context), change, context);
  expect([result.value.total, result.value.groups.get("A")?.total, result.value.groups.get("B")?.total]).toEqual([
    9, 4, 5,
  ]);
  expect(result.value.groups.get("B")?.stale).toBe(true);
  expect(confirmGroups(result.value, change, context)).toEqual(result);
});

test("the first page of a cell answers for the cell alone: its group, its lane and the list count its new work item themselves", () => {
  const context = listContext({ group_by: "label_id", sub_group_by: "assignee_id" });
  const issue = listIssue("x", 4, { label_ids: ["L"], assignee_ids: ["U"], updated_at: afterTime });
  const value: PagedGroups = { total: 0, groups: new Map(), subgroupTotals: new Map() };
  const raw = decodePage(issuePageOf([issue]), pageMeta({ group: "L", subgroup: "U" }), context);
  const confirmed = confirmGroups(
    mergePages(value, raw, context),
    { id: "x", beforeSnapshot: { kind: "absent" }, after: issue },
    context
  ).value;
  expect([
    confirmed.total,
    confirmed.groups.get("L")?.total,
    confirmed.subgroupTotals?.get("U"),
    confirmed.groups.get("L")?.subgroups?.get("U")?.total,
  ]).toEqual([1, 1, 1, 1]);
});
