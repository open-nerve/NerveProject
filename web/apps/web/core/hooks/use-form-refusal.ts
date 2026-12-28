/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useTranslation } from "@nerve/i18n";
// lib
import { formRefusal } from "@/lib/form-refusal";
// local imports
import { useRefusalToast } from "./use-refusal-toast";

/**
 * Shows nerve's refusal of what a form sent as formRefusal decides: each message under its field, by the form's
 * underField (its setError), in the order of fields; else nerve's reason in a toast (useRefusalToast).
 */
export function useFormRefusal<F extends string>(
  fields: readonly F[],
  taken: Readonly<Record<string, F>> = {}
): (error: unknown, underField: (field: F, message: string) => void) => void {
  const { t } = useTranslation();
  const toastRefusal = useRefusalToast();
  return (error, underField) => {
    const refusal = formRefusal(error, fields, taken);
    if (refusal.kind === "toast") {
      toastRefusal(error);
      return;
    }
    for (const field of fields) {
      const message = refusal.fields[field];
      if (message) underField(field, t(message));
    }
  };
}
