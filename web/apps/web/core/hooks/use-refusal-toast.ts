/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useCallback } from "react";
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import type { GroupJoinRefusal } from "@nerve/types";
// lib
import { isUnanswered } from "@/lib/api-error";
import { changeMessageKey, errorMessageKey, problemMessageKey } from "@/lib/error-messages";

/**
 * Why a change failed (M2 design 7.3), as a toast says it: nerve's refusal by its problem's code, or why nerve could not
 * be reached (errorMessageKey), in the page's language. The message of every toast that says such a failure, a
 * promise toast's (setPromiseToast) too (the keyword rule refusal-toast).
 */
export function useRefusalMessage(): (error: unknown) => string {
  const { t } = useTranslation();
  return useCallback((error) => t(errorMessageKey(error)), [t]);
}

/**
 * Says in a toast why a change failed, by the message of messageKey, under the title of titleKey, which takes the values
 * given. Every setToast that says such a failure is this one (the keyword rule refusal-toast). A page that shows some
 * refusals under its fields decides that itself, and calls this for the others.
 */
export function useRefusalToast(
  titleKey = "toast.error",
  messageKey: (error: unknown) => string = errorMessageKey
): (error: unknown, values?: Record<string, unknown>) => void {
  const { t } = useTranslation();
  return useCallback(
    (error, values) => {
      setToast({ type: TOAST_TYPE.ERROR, title: t(titleKey, values), message: t(messageKey(error)) });
    },
    [titleKey, messageKey, t]
  );
}

/**
 * Says in a toast what came of a change that failed, by its title for each: nerve does not have it, and why, or, with
 * no answer to it, that nobody knows (isUnanswered). Titles left out are the general one's.
 */
export function useFailedChangeToast(
  refused = "toast.error",
  unknown = "toast.error"
): ReturnType<typeof useRefusalToast> {
  const refuse = useRefusalToast(refused, changeMessageKey);
  const wonder = useRefusalToast(unknown, changeMessageKey);
  return useCallback((error, values) => (isUnanswered(error) ? wonder : refuse)(error, values), [refuse, wonder]);
}

/**
 * Says in a warning toast why nerve refuses a work item's joining a group, a drop the page therefore does not send
 * (P7b spec 2.7, R4): the message of nerve's problem code, the sentence of nerve's refusal (problemMessageKey); for a
 * person, whom nerve's refusal does not name, whom work items can be assigned to.
 */
export function useJoinRefusalWarning(): (refusal: GroupJoinRefusal) => void {
  const { t } = useTranslation();
  return useCallback(
    (refusal) => {
      const message = refusal === "unassignable" ? "issue.unassignable" : problemMessageKey(refusal);
      setToast({ type: TOAST_TYPE.WARNING, title: t("common.warning"), message: t(message) });
    },
    [t]
  );
}
