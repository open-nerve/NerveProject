/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { DraftCreate, IssueDraftPayload } from "@nerve/api-client";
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
