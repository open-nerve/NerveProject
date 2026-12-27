/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { ReactNode } from "react";
import {
  AlignLeftOutline,
  ArchiveOutline,
  AttachOutline,
  CalendarOutline,
  ChatOutline,
  CyclesOutline,
  IntakeOutline,
  LabelsOutline,
  MembersOutline,
  ModuleOutline,
  ParentOutline,
  PriorityOutline,
  RefreshOutline,
  StateOutline,
  TextOutline,
  WorkItemsOutline,
} from "@makeplane/propel/icons";
// nerve imports
import type { IntakeStatus, IssueActivity } from "@nerve/api-client";
import type { useTranslation } from "@nerve/i18n";
import type { TIssueRelationTypes } from "@nerve/types";
import { renderFormattedDate } from "@nerve/utils";
// components
import { ISSUE_RELATION_OPTIONS } from "@/components/relations";
// local imports
import { ActivityLabel } from "./activity-label";

/**
 * What a row of a work item's activity says: the key of its sentence, whole in each language, whose {actor} is who did
 * it, and what the sentence's other placeholders are; and the icon beside it.
 */
type Sentence = { icon: ReactNode; i18nKey: string; values?: Record<string, ReactNode> };

type Page = ReturnType<typeof useTranslation> & { workspaceSlug: string };

type Describer = (activity: IssueActivity, page: Page) => Sentence;

const named = (name: ReactNode) => <span className="font-medium text-primary">{name}</span>;

/** A link in a new tab; no link without an address. */
const linked = (href: string | null, content: ReactNode, className = "") => (
  <a
    href={href ?? undefined}
    target="_blank"
    rel="noopener noreferrer"
    className={`inline-flex items-center gap-1 font-medium text-primary hover:underline ${className}`}
  >
    {content}
  </a>
);

/**
 * What a change that sets a value or takes it away names, and which of the two it did: nerve gives an empty value, or
 * none, for what is not there.
 */
const changeOf = ({ old_value: before, new_value: after, old_identifier, new_identifier }: IssueActivity) =>
  after ? { set: true, name: after, id: new_identifier } : { set: false, name: before, id: old_identifier };

/** A day set, as the page's language writes it, or taken away. */
const dayOf =
  (set: string, removed: string): Describer =>
  ({ new_value: day }, { language }) => ({
    icon: <CalendarOutline className="size-3.5 text-secondary" aria-hidden="true" />,
    ...(day ? { i18nKey: set, values: { value: named(renderFormattedDate(day, language)) } } : { i18nKey: removed }),
  });

/** A relation, as this work item reads it, to another work item, by its number: made or undone. */
const relationOf =
  (type: TIssueRelationTypes, added: string, removed: string): Describer =>
  (activity) => {
    const { set, name } = changeOf(activity);
    return {
      icon: ISSUE_RELATION_OPTIONS[type].icon(14),
      i18nKey: set ? added : removed,
      values: { value: named(name) },
    };
  };

/** The cycle or the module the work item joined or left, by its name, which links to its page. */
function planned(activity: IssueActivity, workspaceSlug: string, page: "cycles" | "modules"): ReactNode {
  const { name, id } = changeOf(activity);
  const href = id && `/${workspaceSlug}/projects/${activity.project_id}/${page}/${id}`;
  return linked(href, <span className="truncate">{name}</span>, "truncate");
}

/** What was done to a work item's cycle, which it leaves for another in one change (updated), or to its link, by the verb. */
const verbOf = (verb: IssueActivity["verb"], added: string, changed: string, removed: string) =>
  verb === "created" ? added : verb === "updated" ? changed : removed;

/** A triage's sentence, by the status the work item was moved to, which nerve writes as the row's verb. */
const TRIAGED: ReadonlyMap<string, string> = new Map<IntakeStatus, string>([
  ["pending", "intake_issue.activity.pending"],
  ["snoozed", "intake_issue.activity.snoozed"],
  ["accepted", "intake_issue.activity.accepted"],
  ["declined", "intake_issue.activity.declined"],
  ["duplicate", "intake_issue.activity.duplicate"],
]);

/** Each field nerve writes a row of, by its name; a creation's row has none. */
const DESCRIBERS: ReadonlyMap<string | null, Describer> = new Map<string | null, Describer>([
  [
    null,
    () => ({
      icon: <WorkItemsOutline className="size-3.5 text-secondary" aria-hidden="true" />,
      i18nKey: "issue.activity.created",
    }),
  ],
  [
    "name",
    ({ new_value: name }) => ({
      icon: <TextOutline className="size-3.5 text-secondary" aria-hidden="true" />,
      i18nKey: "issue.activity.renamed",
      values: { value: name },
    }),
  ],
  [
    "description",
    () => ({
      icon: <AlignLeftOutline className="size-3.5 text-secondary" aria-hidden="true" />,
      i18nKey: "issue.activity.description",
    }),
  ],
  [
    "state",
    ({ new_value: state }) => ({
      icon: <StateOutline className="size-4 text-secondary" aria-hidden="true" />,
      i18nKey: "issue.activity.state",
      values: { value: named(state) },
    }),
  ],
  [
    "priority",
    ({ new_value: priority }, { t }) => ({
      icon: <PriorityOutline className="size-3.5 text-secondary" aria-hidden="true" />,
      i18nKey: "issue.activity.priority",
      // within a sentence, not a name of its own
      values: { value: named(priority && t(priority).toLowerCase()) },
    }),
  ],
  [
    "parent",
    (activity) => {
      const { set, name } = changeOf(activity);
      return {
        icon: <ParentOutline className="size-3.5 text-secondary" aria-hidden="true" />,
        i18nKey: set ? "issue.activity.parent_set" : "issue.activity.parent_removed",
        values: { value: named(name) },
      };
    },
  ],
  ["start_date", dayOf("issue.activity.start_date_set", "issue.activity.start_date_removed")],
  ["target_date", dayOf("issue.activity.due_date_set", "issue.activity.due_date_removed")],
  [
    "labels",
    (activity) => {
      const { set, name, id } = changeOf(activity);
      return {
        icon: <LabelsOutline className="size-3.5 text-secondary" aria-hidden="true" />,
        i18nKey: set ? "issue.activity.label_added" : "issue.activity.label_removed",
        values: { value: <ActivityLabel labelId={id} name={name ?? ""} /> },
      };
    },
  ],
  [
    "assignees",
    (activity, { workspaceSlug }) => {
      const { set, name, id } = changeOf(activity);
      return {
        icon: <MembersOutline className="size-3.5 text-secondary" aria-hidden="true" />,
        i18nKey: set ? "issue.activity.assignee_added" : "issue.activity.assignee_removed",
        values: { value: linked(id && `/${workspaceSlug}/profile/${id}`, name, "capitalize") },
      };
    },
  ],
  [
    "cycles",
    (activity, { workspaceSlug }) => ({
      icon: <CyclesOutline className="size-4 text-secondary" aria-hidden="true" />,
      i18nKey: verbOf(
        activity.verb,
        "issue.activity.cycle_added",
        "issue.activity.cycle_changed",
        "issue.activity.cycle_removed"
      ),
      values: { value: planned(activity, workspaceSlug, "cycles") },
    }),
  ],
  [
    "modules",
    (activity, { workspaceSlug }) => ({
      icon: <ModuleOutline className="size-4 text-secondary" aria-hidden="true" />,
      i18nKey: activity.verb === "created" ? "issue.activity.module_added" : "issue.activity.module_removed",
      values: { value: planned(activity, workspaceSlug, "modules") },
    }),
  ],
  [
    "link",
    (activity, { t }) => ({
      icon: <ChatOutline className="size-3.5 text-secondary" aria-hidden="true" />,
      i18nKey: verbOf(
        activity.verb,
        "issue.activity.link_added",
        "issue.activity.link_changed",
        "issue.activity.link_removed"
      ),
      values: { link: linked(changeOf(activity).name, t("issue.activity.link")) },
    }),
  ],
  [
    "attachment",
    ({ verb }) => ({
      icon: <AttachOutline className="size-3.5 text-secondary" aria-hidden="true" />,
      i18nKey: verb === "created" ? "issue.activity.attachment_added" : "issue.activity.attachment_removed",
    }),
  ],
  [
    "archived_at",
    ({ new_value: how }) =>
      how === "restore"
        ? {
            icon: <RefreshOutline className="size-3.5 text-secondary" aria-hidden="true" />,
            i18nKey: "issue.activity.restored",
          }
        : {
            icon: <ArchiveOutline className="size-3.5 text-secondary" aria-hidden="true" />,
            i18nKey: "issue.activity.archived",
          },
  ],
  ["relates_to", relationOf("relates_to", "issue.activity.relates_to_added", "issue.activity.relates_to_removed")],
  ["duplicate", relationOf("duplicate", "issue.activity.duplicate_added", "issue.activity.duplicate_removed")],
  ["blocking", relationOf("blocking", "issue.activity.blocking_added", "issue.activity.blocking_removed")],
  ["blocked_by", relationOf("blocked_by", "issue.activity.blocked_by_added", "issue.activity.blocked_by_removed")],
  [
    "intake",
    ({ verb }) => ({
      icon: <IntakeOutline className="size-4 text-secondary" aria-hidden="true" />,
      i18nKey: TRIAGED.get(verb) ?? "intake_issue.activity.updated",
    }),
  ],
]);

/** What the row of an activity says; nothing of a field nerve does not write. */
export const sentenceOf = (activity: IssueActivity, page: Page): Sentence | undefined =>
  DESCRIBERS.get(activity.field)?.(activity, page);
