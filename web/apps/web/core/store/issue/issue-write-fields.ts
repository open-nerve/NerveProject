/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { IntakeIssueUpdate, Issue, IssueCreate, IssueDetail, IssueUpdate } from "@nerve/api-client";
import type { IssueChange, SetChange } from "@nerve/types";
import { ForeseenRefusal } from "@/lib/api-error";

/** Every field a creation takes; whatever else the caller passed stays out of the request. */
export const createBody = (input: IssueCreate) =>
  ({
    name: input.name,
    description_html: input.description_html,
    state_id: input.state_id,
    priority: input.priority,
    assignee_ids: input.assignee_ids,
    label_ids: input.label_ids,
    start_date: input.start_date,
    target_date: input.target_date,
    parent_id: input.parent_id,
    cycle_id: input.cycle_id,
    module_ids: input.module_ids,
  }) satisfies Record<keyof IssueCreate, unknown>;

const given = (ids: readonly string[] | undefined) => (ids?.length ? [...ids] : undefined);

/** A change's request: every field an update takes but the whole sets, whatever else a caller slipped in left out. */
export const changeBody = (change: IssueChange) =>
  ({
    name: change.name,
    description_html: change.description_html,
    state_id: change.state_id,
    priority: change.priority,
    add_assignee_ids: given(change.assignees?.add),
    remove_assignee_ids: given(change.assignees?.remove),
    add_label_ids: given(change.labels?.add),
    remove_label_ids: given(change.labels?.remove),
    sort_order: change.sort_order,
    start_date: change.start_date,
    target_date: change.target_date,
    parent_id: change.parent_id,
    cycle_id: change.cycle_id,
    add_module_ids: given(change.modules?.add),
    remove_module_ids: given(change.modules?.remove),
  }) satisfies Record<Exclude<keyof IssueUpdate, "label_ids" | "assignee_ids" | "module_ids">, unknown>;

/**
 * The content change of a work item in its project's intake, from a change's request (changeBody): the fields nerve
 * takes of one (IntakeIssueUpdate, C9); any other field given fails it before it is sent, refused as nerve refuses a
 * change of a work item in triage (issue.in_triage), so said in its sentence.
 */
export function intakeUpdateBody(body: IssueUpdate): IntakeIssueUpdate {
  const { name, description_html, priority, target_date, ...sets } = body;
  const { add_assignee_ids, remove_assignee_ids, add_label_ids, remove_label_ids, ...other } = sets;
  if (Object.values(other).some((value) => value !== undefined)) throw new ForeseenRefusal("issue.in_triage");
  return {
    name,
    description_html,
    priority,
    target_date,
    add_assignee_ids,
    remove_assignee_ids,
    add_label_ids,
    remove_label_ids,
  };
}

const isSet = (now: readonly string[], { add = [], remove = [] }: SetChange = {}) =>
  add.every((id) => now.includes(id)) && !remove.some((id) => now.includes(id));
const wordsOf = (html: string) => new DOMParser().parseFromString(html, "text/html").body.textContent;

/**
 * Whether the work item, read after a change of it that brought no answer, is as the change makes it of the one held. A
 * text counts as made in nerve's own writing of it too, which is seldom the one sent, as it has the words sent.
 */
export function isMade(change: IssueChange, held: Issue, read: IssueDetail): boolean {
  const { name, description_html: text, labels, assignees, modules, ...fields } = change;
  const before = "description_html" in held ? held.description_html : undefined;
  return (
    (name === undefined || name.trim() === read.name) &&
    (text === undefined ||
      text === read.description_html ||
      (before !== read.description_html && wordsOf(text) === wordsOf(read.description_html))) &&
    isSet(read.label_ids, labels) &&
    isSet(read.assignee_ids, assignees) &&
    isSet(read.module_ids, modules) &&
    Object.entries(fields).every(
      ([field, value]) => value === undefined || value === read[field as keyof typeof fields]
    )
  );
}

/**
 * The fields a held list's membership and display depend on, as one comparable value: the root's observed reads and
 * the writes' confirmation compare the same snapshot.
 */
export const membershipFields = (issue: Issue): string =>
  JSON.stringify([
    issue.project_id,
    issue.workspace_id,
    issue.name,
    issue.sort_order,
    issue.state_id,
    issue.priority,
    issue.label_ids,
    issue.assignee_ids,
    issue.cycle_id,
    issue.module_ids,
    issue.parent_id,
    issue.created_by_id,
    issue.start_date,
    issue.target_date,
    issue.archived_at,
    issue.sub_issues_count,
    issue.link_count,
    issue.attachment_count,
  ]);
