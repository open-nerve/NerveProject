/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useTranslation } from "@nerve/i18n";

/** The longest name of a workspace nerve takes, counted as nerve counts it: in code points (utf8.RuneCountInString). */
const NAME_LIMIT = 80;

/**
 * What the forms that name a workspace check of the name (react-hook-form's validate): that it is filled in, and no
 * longer than nerve takes. Its other rules are nerve's, whose refusal shows under the name, so that a name nerve took
 * never keeps the rest of its workspace's settings from being saved.
 */
export function useWorkspaceNameRule(): (name: string) => true | string {
  const { t } = useTranslation();
  return (name) => {
    if (name.trim() === "") return t("common.errors.required");
    if ([...name].length > NAME_LIMIT) return t("workspace_creation.errors.validation.name_length");
    return true;
  };
}
