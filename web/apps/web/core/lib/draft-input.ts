/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Draft, DraftCreate, IssueDraftPayload } from "@nerve/api-client";
import { isEqual, mapValues, without } from "lodash-es";
import { ForeseenRefusal } from "./api-error";
import { isWrittenAs } from "./nerve-writing";
import { PROJECT_FIELDS } from "./project-fields";
/** Form clears are instructions to omit a payload key; only the top-level project accepts wire null. */
type PayloadEdits = { [K in keyof IssueDraftPayload]?: IssueDraftPayload[K] | null };
export type DraftEdits = PayloadEdits & { project_id?: string | null };
export type DraftField = keyof DraftEdits;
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
const DRAFT_FIELDS = ["project_id", ...Object.keys(CLEARED_BY_EMPTY)] as DraftField[];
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
    /** What was changed in it, of what the edits name; with its project, what they name of the one it has left. */
    readonly fields: readonly DraftField[],
    /** Lets the edits of those fields be saved over it. */
    readonly keepEdits: () => void
  ) {
    super("issue.draft_changed");
  }
}

/**
 * What a form's edits of a draft stand on, field by field: what the form showed before the edit, and what it has sent
 * since. nerve may have taken that though its answer was lost, and it is then no change of another's.
 */
export class DraftBase {
  private readonly shown = new Map<DraftField, unknown>();
  private readonly sent = new Map<DraftField, unknown[]>();
  constructor(opened: Draft) {
    this.standOn(opened);
  }
  /** The edits stand on what the draft holds in the fields: the form shows it, or they were let save over it. */
  readonly standOn = (draft: Draft, fields: readonly DraftField[] = DRAFT_FIELDS): void => {
    for (const field of fields) {
      this.shown.set(field, fieldOf(draft, field));
      this.sent.delete(field);
    }
  };
  /** Whether the edits of the field stand on what the draft holds in it. */
  readonly knows = (draft: Draft, field: DraftField): boolean => {
    const held = fieldOf(draft, field);
    return (
      isEqual(this.shown.get(field), held) ||
      (this.sent.get(field) ?? []).some((value) => (field === "description_html" ? isWrittenAs : isEqual)(value, held))
    );
  };
  /**
   * What saves edits over the draft then held, which keeps all that they do not name. A field they name that was changed
   * elsewhere, to something else than they make of it, is a DraftConflict; not one of a project that the edits take the
   * draft out of, where nothing of it can stay. One that names something of the draft's project is, once the draft is in
   * another.
   */
  readonly input =
    (edits: DraftEdits) =>
    (held: Draft): DraftCreate => {
      const input = draftInput(edits, held.payload);
      const made = { ...held, ...input };
      const named = DRAFT_FIELDS.filter((field) => Object.hasOwn(edits, field));
      const isLeft = made.project_id !== held.project_id;
      const fields = named.filter(
        (field) =>
          !(isLeft && isOfProject(field)) &&
          !isEqual(fieldOf(made, field), fieldOf(held, field)) &&
          !this.knows(held, field)
      );
      const ofProject = named.filter(isOfProject);
      const isMoved = !isLeft && ofProject.length > 0 && !this.knows(held, "project_id");
      if (isMoved || fields.includes("project_id"))
        throw this.conflict(held, ["project_id", ...without(fields, "project_id", ...ofProject), ...ofProject]);
      if (fields.length > 0) throw this.conflict(held, fields);
      for (const field of named) this.sent.set(field, [...(this.sent.get(field) ?? []), fieldOf(made, field)]);
      return input;
    };
  private conflict(held: Draft, fields: readonly DraftField[]) {
    return new DraftConflict(held, fields, () => this.standOn(held, fields));
  }
}
const fieldOf = ({ project_id, payload }: Pick<Draft, "project_id" | "payload">, field: DraftField) =>
  field === "project_id" ? project_id : payload[field];
const isOfProject = (field: DraftField) => (PROJECT_FIELDS as readonly DraftField[]).includes(field);

/**
 * What saves a change made on a draft's row, of the payload held in its turn. One that names something of the project the
 * row showed is not made once the draft is in another, moved there elsewhere: it names nothing there.
 */
export const rowInput =
  (shown: Draft, change: (held: IssueDraftPayload) => DraftEdits) =>
  (held: Draft): DraftCreate => {
    const edits = change(held.payload);
    if (held.project_id !== shown.project_id && PROJECT_FIELDS.some((field) => Object.hasOwn(edits, field)))
      throw new ForeseenRefusal("issue.draft_changed");
    return draftInput(edits, held.payload);
  };
