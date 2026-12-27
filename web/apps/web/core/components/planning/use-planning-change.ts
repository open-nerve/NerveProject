/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// nerve imports
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
// hooks
import { useFollowedChange } from "@/hooks/use-followed-change";
// lib
import type { PlanningDomain } from "@/lib/planning-switch";

/** What says a change made, in each domain's words. */
const CHANGED = {
  cycles: {
    title: "project_cycles.action.update.success.title",
    message: "project_cycles.action.update.success.description",
  },
  modules: {
    title: "project_module.action.update.success.title",
    message: "project_module.action.update.success.description",
  },
} as const satisfies Record<PlanningDomain, Record<string, string>>;

/**
 * A change of a cycle or a module that one of its controls sends as the caller picks a value (a cycle's days; a
 * module's status, days, lead and members; P5a spec 2.5, P6a spec 2.6, R11): the control is busy while the change is
 * out, so that no other is picked over it, and keeps the focus. It shows nerve's value all along: only once nerve has
 * made the change does it say so, the store then giving the new value; refused, it says why, and nerve's value stays.
 * It follows nerve's answer in the session it was sent in, while the control is still there (useFollowedChange): late,
 * the answer reaches the store alone. send gives, once the change has settled, whether the control is still there.
 */
export function usePlanningChange(domain: PlanningDomain) {
  const { t } = useTranslation();
  const { busy, send } = useFollowedChange();
  const { title, message } = CHANGED[domain];
  return {
    busy,
    send: (change: () => Promise<unknown>) =>
      send(change, { done: () => setToast({ type: TOAST_TYPE.SUCCESS, title: t(title), message: t(message) }) }),
  };
}
