/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Draft, DraftCreate, IssueDraftPayload } from "@nerve/api-client";
import { isEqual, mapValues } from "lodash-es";
import { ForeseenRefusal } from "./api-error";
import { PROJECT_FIELDS } from "./project-fields";
/** Form clears are instructions to omit a payload key; only the top-level project accepts wire null. */
type PayloadEdits = { [K in keyof IssueDraftPayload]?: IssueDraftPayload[K] | null };
export type DraftEdits = PayloadEdits & { project_id?: string | null };
/** Each key of a payload, by whether an empty control clears it: a reference or a date, whose "" is no wire value. */
const CLEARED_BY_EMPTY: Record<keyof IssueDraftPayload, boolean> = {
  name: false,
  description_html: false,
  state_id: true,
  priority: false,
  assignee_ids: false,
  label_ids: false,
  parent_id: true,
  start_date: true,
  target_date: true,
  cycle_id: true,
  module_ids: false,
};
export function draftPayload(before: IssueDraftPayload, edits: PayloadEdits = {}): IssueDraftPayload {
  const payload: IssueDraftPayload = {};
  const carry = <K extends keyof IssueDraftPayload>(key: K) => {
    const value = Object.hasOwn(edits, key) ? edits[key] : before[key];
    if (value !== null && value !== undefined && !(value === "" && CLEARED_BY_EMPTY[key])) payload[key] = value;
  };
  for (const key of Object.keys(CLEARED_BY_EMPTY) as (keyof IssueDraftPayload)[]) carry(key);
  return payload;
}
export function draftInput(edits: DraftEdits, before: IssueDraftPayload = {}): DraftCreate {
  return {
    ...(Object.hasOwn(edits, "project_id") ? { project_id: edits.project_id === "" ? null : edits.project_id } : {}),
    payload: draftPayload(before, edits),
  };
}
/** The edits that make a draft what input is, whatever else it holds. */
export const wholeDraft = ({ payload, ...project }: DraftCreate): DraftEdits => ({
  ...mapValues(CLEARED_BY_EMPTY, () => null),
  ...payload,
  ...project,
});

/** What the edits would save over was changed elsewhere since they were begun: the user says which of the two stays. */
export class DraftConflict extends ForeseenRefusal {
  constructor(
    /** The draft as it is now. */
    readonly draft: Draft,
    /** Lets the edits be saved over it. */
    readonly keepEdits: () => void
  ) {
    super("issue.draft_changed");
  }
}

/** The drafts that a form's edits stand on: the one it was opened with, and each it has saved, or was let save over, since. */
export class DraftBase {
  private readonly known: Draft[];
  constructor(opened: Draft) {
    this.known = [opened];
  }
  readonly standOn = (draft: Draft): void => {
    this.known.push(draft);
  };
  /**
   * What saves edits over the draft then held, which keeps all that they do not name. A field they name that was changed
   * elsewhere, to something else than they make of it, is a DraftConflict; not one of a project that the edits take the
   * draft out of, where nothing of it can stay.
   */
  readonly input =
    (edits: DraftEdits) =>
    (held: Draft): DraftCreate => {
      const input = draftInput(edits, held.payload);
      const made = { ...held, ...input };
      const left: readonly string[] = made.project_id === held.project_id ? [] : PROJECT_FIELDS;
      const elsewhere = (Object.keys(edits) as (keyof DraftEdits)[]).some(
        (field) =>
          !left.includes(field) &&
          ![made, ...this.known].some((draft) => isEqual(fieldOf(draft, field), fieldOf(held, field)))
      );
      if (elsewhere) throw new DraftConflict(held, () => this.standOn(held));
      return input;
    };
}
const fieldOf = ({ project_id, payload }: Pick<Draft, "project_id" | "payload">, field: keyof DraftEdits) =>
  field === "project_id" ? project_id : payload[field];
