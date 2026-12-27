/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useTranslation } from "@nerve/i18n";

/** The most characters nerve takes in the name of a cycle, a module or a view, each code point one. */
const NAME_LENGTH = 255;

/**
 * nerve's rule of the name of a cycle, a module or a view, for its form's field: without the white space around it, it
 * is neither empty nor too long. True, or what is wrong with it in the page's language.
 */
export function useNameRule(): (value: string) => true | string {
  const { t } = useTranslation();
  return (value) => {
    const { length } = Array.from(value.trim());
    if (length === 0) return t("title_is_required");
    if (length > NAME_LENGTH) return t("title_should_be_less_than_255_characters");
    return true;
  };
}
