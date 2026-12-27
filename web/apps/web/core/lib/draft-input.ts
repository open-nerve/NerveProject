/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { DraftCreate, IssueDraftPayload } from "@nerve/api-client";
/** Form clears are instructions to omit a payload key; only the top-level project accepts wire null. */
type PayloadEdits = { [K in keyof IssueDraftPayload]?: IssueDraftPayload[K] | null };
export type DraftEdits = PayloadEdits & { project_id?: string | null };
const keys = [
  "name",
  "description_html",
  "state_id",
  "priority",
  "assignee_ids",
  "label_ids",
  "parent_id",
  "start_date",
  "target_date",
  "cycle_id",
  "module_ids",
] as const;
/** Empty reference/date controls mean clear, not a UUID/date wire value. */
const clearedByEmpty = new Set<keyof IssueDraftPayload>([
  "state_id",
  "parent_id",
  "cycle_id",
  "start_date",
  "target_date",
]);
export function draftPayload(before: IssueDraftPayload, edits: PayloadEdits = {}): IssueDraftPayload {
  const payload: IssueDraftPayload = {};
  const carry = <K extends keyof IssueDraftPayload>(key: K) => {
    const value = Object.hasOwn(edits, key) ? edits[key] : before[key];
    if (value !== null && value !== undefined && !(value === "" && clearedByEmpty.has(key))) payload[key] = value;
  };
  for (const key of keys) carry(key);
  return payload;
}
export function draftInput(edits: DraftEdits, before: IssueDraftPayload = {}): DraftCreate {
  return {
    ...(Object.hasOwn(edits, "project_id") ? { project_id: edits.project_id === "" ? null : edits.project_id } : {}),
    payload: draftPayload(before, edits),
  };
}
