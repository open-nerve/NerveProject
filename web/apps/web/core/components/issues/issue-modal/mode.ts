/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Draft, Issue, IssueDraftPayload } from "@nerve/api-client";
import type { useTranslation } from "@nerve/i18n";
import { EIssuesStoreType } from "@nerve/types";
import { draftFormData, draftPayloadFields } from "./draft-form";
import type { IssueFormData, IssueFormValues } from "./types";

/** What the form starts with: of its fields, those that are given. */
type Start = Partial<IssueFormValues>;
type ButtonText = { default: string; loading: string };

/**
 * What the modal is opened for. Each kind takes what it has a use for, and nothing else; what the modal does by its
 * kind, issueModalUse says. A new one is written here first: it compiles once issueModalUse says all of it.
 */
export type IssueModalMode =
  /** A new work item. */
  | {
      kind: "create";
      data?: Start;
      /** The list page it is created from, which creates it; the route's unless given. */
      storeType?: EIssuesStoreType;
      /** The projects it may be created in; all in which the caller may, unless given. */
      allowedProjectIds?: string[];
      /** Whether it is of the project it starts in, and of no other. */
      isProjectFixed?: boolean;
      /** Follows its creation, before the modal closes; a draft saved instead is none. */
      onCreated?: (issue: Issue) => Promise<void>;
    }
  /** A work item's edit. Its description is read as the form opens. */
  | { kind: "edit"; data: Start & { id: string }; storeType?: EIssuesStoreType }
  /** The acceptance of a work item of an intake: accepted, and then changed as the form says. */
  | {
      kind: "accept";
      data: Start & { id: string; description_html: string };
      onAccept: () => Promise<void>;
      title: string;
      button: ButtonText;
    }
  /** A new work item that starts as a copy of another. */
  | {
      kind: "copy";
      sourceIssueId: string;
      data: Start;
      storeType: EIssuesStoreType;
      /** Whether the source's description is read as the form opens; else data has it. */
      readsDescription: boolean;
    }
  /** A new draft. */
  | { kind: "draft-create" }
  /** A draft's edit; and its publish, where the form offers it. */
  | { kind: "draft-edit"; draft: Draft; offersPublish: boolean }
  /** A new draft that starts as a copy of another, with all that its payload holds. */
  | { kind: "draft-copy"; seed: IssueDraftPayload; projectId: string | null };
/** What the edit of a draft turns to once another tab has published or deleted that: a new draft of what is in it. */
export type GoneDraftMode = { kind: "draft-gone"; draft: Draft };

/** What the modal does by its kind. */
export type IssueModalUse = {
  /** Whether it is of a draft; else of a work item. */
  isDraft: boolean;
  /** Whether nerve has what it is opened on, which its submit changes; else its submit makes a new one. */
  isStored: boolean;
  /** The id of what it is opened on: of the one it changes, or copies. */
  subject: string | undefined;
  /** The work item whose description the form reads; none, and it is as the form's start has it. */
  readsDescriptionOf: string | undefined;
  /** What a draft's copy holds, on which the form's edits go. */
  seed: IssueDraftPayload | undefined;
  /** Whether what it makes may hold another's images, which nerve then copies (ContentCopy). */
  copiesContent: boolean;
  /** The list page that writes it; the route's unless said. */
  storeType: EIssuesStoreType | undefined;
  /** Whether its project is not the form's to change. */
  isProjectFixed: boolean;
  /** Whether the form offers to publish the draft. */
  offersPublish: boolean;
  /** Whether it links to the work item once changed, as to one created. */
  linksOnceChanged: boolean;
  title: string;
  button: ButtonText;
};

/** A new work item, with nothing given: what each kind says differs from it. */
const PLAIN = {
  isDraft: false,
  isStored: false,
  subject: undefined,
  readsDescriptionOf: undefined,
  seed: undefined,
  copiesContent: false,
  storeType: undefined,
  isProjectFixed: false,
  offersPublish: false,
  linksOnceChanged: false,
} satisfies Omit<IssueModalUse, "title" | "button">;
/** A draft is written through no list page. */
const DRAFT = { ...PLAIN, isDraft: true, storeType: EIssuesStoreType.DEFAULT };

/** What the modal does by its kind, with what its form starts with. */
export function issueModalUse(
  mode: IssueModalMode | GoneDraftMode,
  t: ReturnType<typeof useTranslation>["t"]
): { use: IssueModalUse; data: IssueFormData | undefined } {
  const create = { title: t("create_new_issue"), button: { default: t("save"), loading: t("saving") } };
  const edit = { title: t("update"), button: { default: t("update"), loading: t("updating") } };
  const draft = { title: t("create_a_draft"), button: { default: t("save_to_drafts"), loading: t("saving") } };
  switch (mode.kind) {
    case "create": {
      const { data, storeType, isProjectFixed = false } = mode;
      return { use: { ...PLAIN, ...create, storeType, isProjectFixed }, data };
    }
    case "edit": {
      const { data, storeType } = mode;
      const stored = { isStored: true, subject: data.id, readsDescriptionOf: data.id, isProjectFixed: true };
      return { use: { ...PLAIN, ...edit, ...stored, storeType }, data };
    }
    case "accept": {
      const { data, title, button } = mode;
      const stored = { isStored: true, subject: data.id, isProjectFixed: true, linksOnceChanged: true };
      return { use: { ...PLAIN, ...stored, title, button }, data };
    }
    case "copy": {
      const { data, sourceIssueId: subject, storeType, readsDescription } = mode;
      const readsDescriptionOf = readsDescription ? subject : undefined;
      const copy = { subject, readsDescriptionOf, copiesContent: true, isProjectFixed: true };
      return { use: { ...PLAIN, ...create, ...copy, storeType }, data };
    }
    case "draft-create":
      return { use: { ...DRAFT, ...draft }, data: undefined };
    case "draft-edit": {
      const { offersPublish } = mode;
      const stored = { isStored: true, subject: mode.draft.id };
      return { use: { ...DRAFT, ...edit, ...stored, offersPublish }, data: draftFormData(mode.draft) };
    }
    case "draft-copy": {
      const { seed, projectId } = mode;
      return {
        use: { ...DRAFT, ...draft, seed, copiesContent: true },
        data: { ...draftPayloadFields(seed), project_id: projectId },
      };
    }
    case "draft-gone": {
      const button = { default: t("content_files.draft.save_as_new"), loading: t("saving") };
      return {
        use: { ...DRAFT, ...draft, button, seed: mode.draft.payload, copiesContent: true },
        data: draftFormData(mode.draft),
      };
    }
  }
}
