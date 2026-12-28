/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it } from "vitest";
import type { ProjectIssueFilters } from "@nerve/api-client";
import {
  workItemFiltersAdapter,
  FilterInstance,
  WorkItemFilterStore,
  buildWorkItemFilterExpressionFromConditions,
} from "@nerve/shared-state";
import { ISSUE_DISPLAY_FILTERS_BY_PAGE } from "@nerve/constants";
import { EIssuesStoreType } from "@nerve/types";
import type { TWorkItemFilterProperty, TWorkItemFilterExpression } from "@nerve/types";
const A = "019a0000-0000-7000-8000-000000000001";
const B = "019a0000-0000-7000-8000-000000000002";
import { listContext, listIssue } from "@/store/issue/fake-issues";
import { issueMembership } from "./issue-membership";
import {
  groupedIssueField,
  issueFieldForGroup,
  memberListQuery,
  projectListQuery,
  toCycleFilters,
  toFilterExpression,
  toMemberFilters,
  toModuleFilters,
  toProjectFilters,
  toWorkspaceFilters,
} from "./issue-filters";
it("an expression becomes nerve's words and back, two conditions on one date staying two", () => {
  expect(
    toProjectFilters({
      and: [
        { state_id__in: `${A},${B}` },
        { target_date__range: "2026-10-01," },
        { target_date__range: ",2026-10-31" },
      ],
    })
  ).toEqual({ state_id: [A, B], target_date: ["2026-10-01..", "..2026-10-31"] });
  expect(
    toProjectFilters(toFilterExpression({ label_id: ["none", A], target_date: ["2026-10-01..", "..2026-10-31"] }))
  ).toEqual({ label_id: ["none", A], target_date: ["2026-10-01..", "..2026-10-31"] });
});
it("a list asks in nerve's words for what its display says, a member's leaving out what nerve does not take there", () => {
  expect(
    projectListQuery(
      {},
      { layout: "kanban", group_by: "labels", sub_group_by: "assignees", order_by: "-labels__name", sub_issue: false }
    )
  ).toEqual({ group_by: "label_id", sub_group_by: "assignee_id", order_by: "-label_name", sub_issue: false });
  expect(
    memberListQuery({ state_id: [A], label_id: ["none"] }, { group_by: "project", order_by: "broken" }, "created")
  ).toEqual({
    relation: "created",
    label_id: ["none"],
    group_by: "project_id",
    order_by: "-created_at",
    sub_issue: true,
  });
});

// A wire grouping's keys are read from the work item field that holds them;
// modules, like labels, from the array (M6 P3b spec 2.6).
it("reads each wire grouping's keys from the work item field holding them", () => {
  expect(groupedIssueField("module_id")).toBe("module_ids");
  expect(groupedIssueField("label_id")).toBe("label_ids");
  expect(groupedIssueField("cycle_id")).toBe("cycle_id");
  expect(groupedIssueField("state_group")).toBe("state_id");
  expect(issueFieldForGroup("labels")).toBe("label_ids");
});

it.each(["attachment_count", "-attachment_count"])("preserves attachment order %s in both list scopes", (order_by) => {
  expect(projectListQuery({}, { order_by }).order_by).toBe(order_by);
  expect(memberListQuery({}, { order_by }, "assigned").order_by).toBe(order_by);
});

// M6 P7b spec 2.8: a table header's sort by the cycles' or the modules' names, saved or picked, is sent as it is.
it.each(["cycle_name", "-cycle_name", "module_name", "-module_name"])(
  "preserves the planning name order %s in both list scopes",
  (order_by) => {
    expect(projectListQuery({}, { order_by }).order_by).toBe(order_by);
    expect(memberListQuery({}, { order_by }, "assigned").order_by).toBe(order_by);
  }
);

it("a condition on subscribers comes back as it was saved", () => {
  expect(toProjectFilters(toFilterExpression({ subscriber_id: ["me"] }))).toEqual({ subscriber_id: ["me"] });
});

it("a date asked to be none and a day at once is left out", () => {
  expect(toProjectFilters({ and: [{ target_date__exact: "none" }, { target_date__exact: "2026-10-01" }] })).toEqual({});
});

it("lanes without groups are not asked for", () => {
  expect(projectListQuery({}, { layout: "kanban", sub_group_by: "labels" })).toEqual({
    order_by: "-created_at",
    sub_issue: true,
  });
});

it.each([
  ["the table, which is never divided", "spreadsheet", {}],
  ["the calendar, which divides by the day", "calendar", { group_by: "target_date" }],
])("%s asks for none of the groupings that the page keeps for its other layouts", (_, layout, fields) => {
  const {
    order_by: _order,
    sub_issue: _sub,
    ...asked
  } = projectListQuery({}, { layout, group_by: "state", sub_group_by: "labels" });
  expect(asked).toEqual(fields);
});

// Each property takes its own words.
it.each([
  ["state_id", A, `${A},${B}`, [A, B]],
  [
    "state_group",
    "started",
    "backlog,unstarted,started,completed,cancelled",
    ["backlog", "unstarted", "started", "completed", "cancelled"],
  ],
  ["priority", "none", "urgent,high,medium,low,none", ["urgent", "high", "medium", "low", "none"]],
  ["label_id", "None", `None,${A}`, ["none", A]],
  ["assignee_id", "me", `None,me,${A}`, ["none", "me", A]],
  ["created_by_id", "me", `me,${A}`, ["me", A]],
  ["mention_id", "me", `me,${A}`, ["me", A]],
  ["subscriber_id", "me", `me,${A}`, ["me", A]],
])("%s takes one value or several, and no range", (field, single, input, values) => {
  expect(toProjectFilters({ [`${field}__exact`]: single })).toEqual({ [field]: [single === "None" ? "none" : single] });
  expect(toProjectFilters({ [`${field}__in`]: input })).toEqual({ [field]: values });
  expect(toProjectFilters({ [`${field}__range`]: input })).toEqual({});
  expect(toProjectFilters({ [`${field}__exact`]: input })).toEqual({});
});

it.each([
  ["state", "state_id", A],
  ["labels", "label_id", A],
  ["assignees", "assignee_id", "me"],
  ["created_by", "created_by_id", "me"],
  ["mentions", "mention_id", "me"],
  ["subscriber", "subscriber_id", "me"],
])("the controls' %s is nerve's %s", (property, field, value) => {
  expect(toProjectFilters({ [`${property}__in`]: value })).toEqual({ [field]: [value] });
});

it.each(["start_date", "target_date"])("%s keeps every day and range asked for, each as its own condition", (field) => {
  expect(
    toProjectFilters({
      and: [
        { [`${field}__exact`]: "2026-10-10" },
        { [`${field}__range`]: "2026-10-01,2026-10-31" },
        { [`${field}__range`]: "2026-10-01," },
        { [`${field}__range`]: ",2026-10-31" },
        { [`${field}__exact`]: "2026-10-10" },
      ],
    })
  ).toEqual({ [field]: ["2026-10-10", "2026-10-01..2026-10-31", "2026-10-01..", "..2026-10-31", "2026-10-10"] });
  expect(toProjectFilters({ [`${field}__exact`]: "None" })).toEqual({ [field]: ["none"] });
  expect(toProjectFilters({ [`${field}__in`]: "2026-10-10" })).toEqual({});
});

it.each([
  ["state_id", "me"],
  ["label_id", "me"],
  ["created_by_id", "none"],
  ["mention_id", "none"],
  ["subscriber_id", "none"],
  ["priority", "highest"],
  ["state_group", "done"],
  ["assignee_id", "not-a-uuid"],
])("%s leaves out a value it does not take: %s", (field, value) => {
  expect(toProjectFilters({ [`${field}__in`]: value })).toEqual({});
  expect(toProjectFilters({ [`${field}__in`]: `,${value}` })).toEqual({});
});

it.each([
  "2026-02-29",
  "2026-13-01",
  "2026-1-01",
  "2026-10-32",
  "..",
  "2026-10-31..2026-10-01",
  "2026-10-01..2026-02-30",
  "2026-10-01;after",
  "1_weeks;after;fromnow",
])("a saved date that is none is left out, the other conditions staying: %s", (value) => {
  expect(toFilterExpression({ target_date: [value], priority: ["high"] })).toEqual({ and: [{ priority__in: "high" }] });
  expect(projectListQuery({ target_date: [value] })).toEqual({ order_by: "-created_at", sub_issue: true });
});

it("a property other than a date that is asked for twice is left out whole: nerve cannot be asked for both", () => {
  expect(toProjectFilters({ and: [{ label_id__in: A }, { label_id__in: B }, { priority__in: "high" }] })).toEqual({
    priority: ["high"],
  });
  expect(toProjectFilters({ and: [{ priority__exact: "high" }, { priority__in: "high,low" }] })).toEqual({});
});

it("damaged filters ask nerve for nothing, whatever else they name", () => {
  const damaged = JSON.parse(
    '{"priority":["high","broken"],"assignee_id":"me","state_group":null,"start_date":[7],"label_id":[],"cycle_id":["x"],"archived":["true"],"order_by":"broken"}'
  );
  expect(toFilterExpression(damaged)).toEqual({});
  expect(projectListQuery(damaged)).toEqual({ order_by: "-created_at", sub_issue: true });
  for (const value of [null, 42, "broken", [], { and: null }, { and: [{ or: [] }] }]) {
    expect(toProjectFilters(JSON.parse(JSON.stringify(value)))).toEqual({});
    expect(toFilterExpression(JSON.parse(JSON.stringify(value)))).toEqual({});
  }
  expect(toProjectFilters({ and: [{ target_date__exact: "none" }, { target_date__exact: "none" }] })).toEqual({});
  expect(toFilterExpression({ target_date: ["none", "2026-10-10"] })).toEqual({});
});

it("every saved property comes back the same from the filter controls", () => {
  const saved: ProjectIssueFilters = {
    state_id: [A, B],
    state_group: ["started"],
    priority: ["none"],
    label_id: ["none", A],
    assignee_id: ["none", "me", A],
    created_by_id: ["me"],
    mention_id: [B],
    subscriber_id: ["me"],
    start_date: ["2026-10-01..", "..2026-10-31"],
    target_date: ["2026-10-10", "2026-10-01..2026-10-31"],
  };
  const internal = workItemFiltersAdapter.toInternal(toFilterExpression(saved));
  expect(internal).not.toEqual([]);
  expect(toProjectFilters(workItemFiltersAdapter.toExternal(internal))).toEqual(saved);
});

it("the last condition taken away in the controls leaves no filter", () => {
  const emitted: TWorkItemFilterExpression[] = [];
  const instance = new FilterInstance<TWorkItemFilterProperty, TWorkItemFilterExpression>({
    adapter: workItemFiltersAdapter,
    initialExpression: { priority__in: "high" },
    onExpressionChange: (expression) => emitted.push(expression),
  });
  instance.removeCondition(instance.allConditions[0]!.id);
  expect(emitted).toEqual([{}]);
  expect(toProjectFilters(emitted[0]!)).toEqual({});
});

it("a member's list leaves out the properties nerve does not take there, and always says how the work items are his", () => {
  expect(
    memberListQuery(
      {
        state_id: [A],
        assignee_id: [A],
        created_by_id: [A],
        mention_id: [A],
        subscriber_id: [A],
        project_id: [A],
        state_group: ["started"],
        priority: ["low"],
        label_id: ["none", B],
        start_date: ["2026-10-01..", "..2026-10-31"],
      },
      { layout: "kanban", group_by: "state_id", sub_group_by: "label_id" },
      "subscribed"
    )
  ).toEqual({
    relation: "subscribed",
    project_id: [A],
    state_group: ["started"],
    priority: ["low"],
    label_id: ["none", B],
    start_date: ["2026-10-01..", "..2026-10-31"],
    order_by: "-created_at",
    sub_issue: true,
  });
  expect(memberListQuery({ project_id: ["none"], priority: ["broken"] }, {}, "assigned")).toEqual({
    relation: "assigned",
    order_by: "-created_at",
    sub_issue: true,
  });
});

it.each(["project", "project_id", "unknown", "constructor", "toString", "__proto__"])(
  "a project's list is not grouped by %s, and then has no lanes either",
  (group_by) => {
    expect(projectListQuery({}, { layout: "kanban", group_by, sub_group_by: "label_id" })).toEqual({
      order_by: "-created_at",
      sub_issue: true,
    });
  }
);

it("a range open at its end and one open at its start stay two in the controls", () => {
  const expression = { and: [{ start_date__range: "2026-10-01," }, { start_date__range: ",2026-10-31" }] };
  const internal = workItemFiltersAdapter.toInternal(expression);
  expect(internal).toHaveLength(2);
  expect(workItemFiltersAdapter.toExternal(internal)).toEqual(expression);
});

it("a saved condition on subscribers stays while the controls change the others and add new ones", () => {
  const emitted: TWorkItemFilterExpression[] = [];
  const store = new WorkItemFilterStore();
  const instance = store.getOrCreateFilter({
    entityType: EIssuesStoreType.PROJECT,
    entityId: "project",
    initialExpression: { and: [{ subscriber_id__in: "me" }, { priority__in: "high" }] },
    onExpressionChange: (expression) => emitted.push(expression),
  });
  store.updateFilterValueFromSidebar(EIssuesStoreType.PROJECT, "project", {
    property: "priority",
    operator: "in",
    value: ["low"],
  });
  expect(toProjectFilters(emitted.at(-1)!)).toEqual({ subscriber_id: ["me"], priority: ["low"] });
  store.updateFilterValueFromSidebar(EIssuesStoreType.PROJECT, "project", {
    property: "state_group",
    operator: "in",
    value: ["started"],
  });
  expect(toProjectFilters(emitted.at(-1)!)).toEqual({
    subscriber_id: ["me"],
    priority: ["low"],
    state_group: ["started"],
  });
  const priority = instance.allConditions.find((condition) => condition.property === "priority")!;
  instance.updateConditionProperty(priority.id, "label_id", "in");
  instance.updateConditionValue(priority.id, ["none", A]);
  expect(toProjectFilters(emitted.at(-1)!)).toEqual({
    subscriber_id: ["me"],
    label_id: ["none", A],
    state_group: ["started"],
  });
  instance.updateConditionOperator(priority.id, "exact");
  instance.updateConditionValue(priority.id, "none");
  expect(toProjectFilters(emitted.at(-1)!)).toEqual({
    subscriber_id: ["me"],
    label_id: ["none"],
    state_group: ["started"],
  });
  expect(
    toProjectFilters(
      buildWorkItemFilterExpressionFromConditions([
        { property: "subscriber_id", operator: "in", value: ["me"] },
        { property: "target_date", operator: "range", value: ["", "2026-10-31"] },
      ])!
    )
  ).toEqual({ subscriber_id: ["me"], target_date: ["..2026-10-31"] });
});

it.each([null, { order_by: null }, { order_by: 4 }, { order_by: [] }])(
  "display settings damaged as %j go by the defaults",
  (display) => {
    const damaged = JSON.parse(JSON.stringify(display));
    expect(projectListQuery({}, damaged)).toEqual({ order_by: "-created_at", sub_issue: true });
    expect(memberListQuery({}, damaged, "assigned")).toEqual({
      relation: "assigned",
      order_by: "-created_at",
      sub_issue: true,
    });
  }
);

it.each([
  ["2026-09-30", false],
  ["2026-10-01", true],
  ["2026-10-31", true],
  ["2026-11-01", false],
  [null, false],
])("a start date of %s is within two open ranges, whose own days are in them: %s", (start_date, want) => {
  const query = projectListQuery(
    toProjectFilters({ and: [{ start_date__range: "2026-10-01," }, { start_date__range: ",2026-10-31" }] })
  );
  expect(issueMembership(listIssue("row", 1, { start_date }), listContext(query))).toBe(want);
});

it.each(["start_date", "target_date"] as const)("a year zero leaves %s out, the others staying", (field) => {
  for (const value of ["0000-01-01", "0000-01-01..", "..0000-12-31", "0000-01-01..0001-01-01"]) {
    const filters = { [field]: [value, "2026-10-01"], priority: ["high"] };
    const expression = {
      and: [
        { [`${field}__${value.includes("..") ? "range" : "exact"}`]: value.replace("..", ",") },
        { priority__in: "high" },
      ],
    };
    expect.soft(toProjectFilters(expression)).toEqual({ priority: ["high"] });
    expect.soft(toFilterExpression(filters)).toEqual({ and: [{ priority__in: "high" }] });
    expect.soft(projectListQuery(filters)).toEqual({ priority: ["high"], order_by: "-created_at", sub_issue: true });
    expect
      .soft(memberListQuery(filters, {}, "assigned"))
      .toEqual({ relation: "assigned", priority: ["high"], order_by: "-created_at", sub_issue: true });
  }
});

it.each(["start_date", "target_date"] as const)("%s takes the first year and the last there are", (field) => {
  for (const value of ["0001-01-01", "9999-12-31", "0001-01-01..", "..9999-12-31", "0001-01-01..9999-12-31"]) {
    const filters = { [field]: [value], priority: ["high"] };
    expect(toProjectFilters(toFilterExpression(filters))).toEqual(filters);
    expect(projectListQuery(filters)).toEqual({ ...filters, order_by: "-created_at", sub_issue: true });
    expect(memberListQuery(filters, {}, "created")).toEqual({
      ...filters,
      relation: "created",
      order_by: "-created_at",
      sub_issue: true,
    });
  }
});

it.each(["state_id", "label_id", "assignee_id", "created_by_id", "mention_id", "subscriber_id"] as const)(
  "an id of %s written in capitals is asked for as nerve writes it",
  (field) => {
    const input = { [field]: [A.toUpperCase()] };
    expect.soft(toProjectFilters({ [`${field}__in`]: A.toUpperCase() })).toEqual({ [field]: [A] });
    expect.soft(toFilterExpression(input)).toEqual({ and: [{ [`${field}__in`]: A }] });
    expect.soft(projectListQuery(input)).toEqual({ [field]: [A], order_by: "-created_at", sub_issue: true });
  }
);

it("conditions with ids in capitals hold the work items of those ids, in a project's list and in a member's", () => {
  const row = listIssue("row", 1, { state_id: A, assignee_ids: [A], label_ids: [A], created_by_id: A });
  const query = projectListQuery(
    toProjectFilters(
      toFilterExpression({
        state_id: [A.toUpperCase()],
        label_id: [A.toUpperCase()],
        assignee_id: [A.toUpperCase()],
        created_by_id: [A.toUpperCase()],
      })
    )
  );
  expect.soft(issueMembership(row, listContext(query))).toBe(true);
  const memberQuery = memberListQuery({ project_id: [A.toUpperCase()], label_id: [A.toUpperCase()] }, {}, "created");
  expect
    .soft(memberQuery)
    .toEqual({ relation: "created", project_id: [A], label_id: [A], order_by: "-created_at", sub_issue: true });
  expect
    .soft(
      issueMembership(
        { ...row, project_id: A },
        {
          ...listContext(),
          scope: "member",
          workspaceSlug: "ws",
          workspaceID: row.workspace_id,
          userID: A,
          query: memberQuery,
        }
      )
    )
    .toBe(true);
});

it("extracts member project conditions without admitting them to project filters", async () => {
  const expression = { and: [{ project_id__in: A.toUpperCase() }, { priority__in: "high" }] };
  expect(toMemberFilters(expression)).toEqual({ project_id: [A], priority: ["high"] });
  expect(toProjectFilters(expression)).toEqual({ priority: ["high"] });
  expect(toMemberFilters({ and: [{ project_id__in: A }, { project_id__exact: A }, { priority__in: "low" }] })).toEqual({
    priority: ["low"],
  });
  expect(
    toMemberFilters(JSON.parse(JSON.stringify({ and: [{ and: [{ project_id__in: A }] }, { priority__in: "high" }] })))
  ).toEqual({ priority: ["high"] });
});

it("member expression cleaning excludes project-only filters while keeping supported conditions", async () => {
  expect(
    toMemberFilters({
      and: [
        { state_id__in: A },
        { assignee_id__in: A },
        { created_by_id__in: A },
        { subscriber_id__in: A },
        { priority__in: "high" },
        { project_id__in: A },
      ],
    })
  ).toEqual({ project_id: [A], priority: ["high"] });
});

it("logical empty membership stays false even with unknown entities or relation fields", () => {
  const context = { ...listContext({ subscriber_id: [A] }), empty: true };
  for (const issue of [undefined, null, listIssue("x", 1)]) expect(issueMembership(issue, context)).toBe(false);
});

// A work item's cycle and modules as filter words, "none" among them as for labels (P7b spec 2.3, R7).
it("reads, writes back and cleans the cycle and module words, none among them", () => {
  const saved: ProjectIssueFilters = { cycle_id: ["none", A], module_id: ["none", B] };
  expect(
    toProjectFilters({ and: [{ cycle_id__in: `None,${A.toUpperCase()}` }, { module_id__in: `none,${B}` }] })
  ).toEqual(saved);
  expect(toFilterExpression(saved)).toEqual({ and: [{ cycle_id__in: `none,${A}` }, { module_id__in: `none,${B}` }] });
  const internal = workItemFiltersAdapter.toInternal(toFilterExpression(saved));
  expect(internal).toHaveLength(2);
  expect(toProjectFilters(workItemFiltersAdapter.toExternal(internal))).toEqual(saved);
  expect(projectListQuery({ cycle_id: ["none", A], module_id: [B, "me"] })).toEqual({
    cycle_id: ["none", A],
    order_by: "-created_at",
    sub_issue: true,
  });
  expect(toProjectFilters({ and: [{ cycle_id__in: "current" }, { module_id__exact: B }] })).toEqual({ module_id: [B] });
});

// "My work items" answers 422 to either word (P7b R22): neither filters nor groups a member list.
it.each([
  ["cycle", "cycle_id"],
  ["module", "module_id"],
])("a member list neither filters nor groups by the %s word that a project list groups by", (group_by, wire) => {
  expect(projectListQuery({}, { group_by }).group_by).toBe(wire);
  expect(memberListQuery({ cycle_id: [A], module_id: ["none"], priority: ["high"] }, { group_by }, "created")).toEqual({
    relation: "created",
    priority: ["high"],
    order_by: "-created_at",
    sub_issue: true,
  });
});

/** What each page sends of the filters it offers. The sub-work items' are applied on the page itself. */
const SENT = {
  issues: toProjectFilters,
  cycle_issues: toCycleFilters,
  module_issues: toModuleFilters,
  archived_issues: toProjectFilters,
  workspace_issues: toWorkspaceFilters,
  profile_issues: toMemberFilters,
} satisfies Record<string, (expression: TWorkItemFilterExpression) => ProjectIssueFilters>;
it("says of every page that offers filters what it sends", () => {
  expect([...Object.keys(SENT), "sub_work_items"].toSorted()).toEqual(
    Object.keys(ISSUE_DISPLAY_FILTERS_BY_PAGE).toSorted()
  );
});
/** A value the words take, with the operators their controls write. */
const CHOSEN: Partial<Record<TWorkItemFilterProperty, string>> = {
  priority: "high",
  state_group: "started",
  start_date: "2026-10-01",
  target_date: "2026-10-01",
};
it.each(
  Object.entries(SENT).flatMap(([page, sent]) =>
    ISSUE_DISPLAY_FILTERS_BY_PAGE[page]!.filters.map((property) => ({ page, property, sent }))
  )
)("sends nerve the $property that $page offers a filter by", ({ property, sent }) => {
  const value = CHOSEN[property] ?? A;
  const other = property.endsWith("_date") ? "range" : "in";
  const wire = other === "range" ? `${value}..2026-10-31` : value;
  expect(sent({ and: [{ [`${property}__exact`]: value }] })).toEqual({ [property]: [value] });
  expect(sent({ and: [{ [`${property}__${other}`]: other === "range" ? `${value},2026-10-31` : value }] })).toEqual({
    [property]: [wire],
  });
});
