/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { IssueListGroupField, IssueListOrder } from "@nerve/api-client";
import { EIssueLayoutTypes, type TIssueGroupByOptions, type TIssueOrderByOptions } from "@nerve/types";

/** The display controls' groupings, each with nerve's field that it groups by. */
const GROUPINGS: Record<NonNullable<TIssueGroupByOptions>, IssueListGroupField> = {
  state: "state_id",
  "state_detail.group": "state_group",
  priority: "priority",
  labels: "label_id",
  assignees: "assignee_id",
  created_by: "created_by_id",
  target_date: "target_date",
  project: "project_id",
  cycle: "cycle_id",
  module: "module_id",
};
/** Whether a word read back from the browser is one of the controls' groupings. */
export const isGrouping = (word: unknown): word is NonNullable<TIssueGroupByOptions> =>
  typeof word === "string" && Object.hasOwn(GROUPINGS, word);
/** nerve's field for a grouping, in the controls' word or its own. */
export const groupField = (word: string | null | undefined): IssueListGroupField | undefined =>
  Object.entries(GROUPINGS).find(([control, field]) => word === control || word === field)?.[1];
/** The controls' word for nerve's field. */
export const groupingOf = (field: IssueListGroupField | null): NonNullable<TIssueGroupByOptions> | undefined =>
  Object.keys(GROUPINGS)
    .filter(isGrouping)
    .find((word) => GROUPINGS[word] === field);

/** nerve's orders, each with the display controls' word for it. */
const ORDERS: Record<IssueListOrder, TIssueOrderByOptions> = {
  created_at: "created_at",
  "-created_at": "-created_at",
  updated_at: "updated_at",
  "-updated_at": "-updated_at",
  start_date: "start_date",
  "-start_date": "-start_date",
  target_date: "target_date",
  "-target_date": "-target_date",
  priority: "priority",
  "-priority": "-priority",
  state_name: "state__name",
  "-state_name": "-state__name",
  label_name: "labels__name",
  "-label_name": "-labels__name",
  assignee_name: "assignees__first_name",
  "-assignee_name": "-assignees__first_name",
  cycle_name: "cycle_name",
  "-cycle_name": "-cycle_name",
  module_name: "module_name",
  "-module_name": "-module_name",
  sub_issues_count: "sub_issues_count",
  "-sub_issues_count": "-sub_issues_count",
  link_count: "link_count",
  "-link_count": "-link_count",
  attachment_count: "attachment_count",
  "-attachment_count": "-attachment_count",
  sort_order: "sort_order",
};
const orders = Object.keys(ORDERS) as IssueListOrder[];
/** Whether a word read back from the browser is an order nerve's lists take. */
export const isListOrder = (word: unknown): word is IssueListOrder =>
  typeof word === "string" && Object.hasOwn(ORDERS, word);
/** The controls' word for nerve's order. */
export const orderWord = (order: IssueListOrder): TIssueOrderByOptions => ORDERS[order];
/** Whether a word read back from the browser is an order in the controls' words. */
export const isOrderWord = (word: unknown): word is TIssueOrderByOptions =>
  orders.some((order) => word === ORDERS[order]);
/** nerve's order for a word, in the controls' word or its own; the newest first for any other. */
export const listOrder = (word: unknown): IssueListOrder =>
  orders.find((order) => word === order || word === ORDERS[order]) ?? "-created_at";

type Grouped = Readonly<{ group_by?: string | null; sub_group_by?: string | null }>;
/** How each layout divides its list: into groups, and those into the cells of lanes. */
const LAYOUT_GROUPING: Record<EIssueLayoutTypes, (display: Grouped) => [string?, string?]> = {
  [EIssueLayoutTypes.LIST]: ({ group_by }) => [group_by ?? undefined],
  [EIssueLayoutTypes.KANBAN]: ({ group_by, sub_group_by }) => [group_by ?? undefined, sub_group_by ?? undefined],
  [EIssueLayoutTypes.CALENDAR]: () => ["target_date"],
  [EIssueLayoutTypes.SPREADSHEET]: () => [],
};
/** Whether a word, a preference's or one read back from the browser, is one of the layouts. */
export const isLayout = (word: unknown): word is EIssueLayoutTypes =>
  typeof word === "string" && Object.hasOwn(LAYOUT_GROUPING, word);
/** nerve's fields that the display divides its list by; as a list does where it names no layout. */
export function groupFields(display: Grouped & { layout?: unknown }): [IssueListGroupField?, IssueListGroupField?] {
  const [group, lane] = LAYOUT_GROUPING[isLayout(display.layout) ? display.layout : EIssueLayoutTypes.LIST](display);
  return [groupField(group), groupField(lane)];
}
