/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation as useI18nextTranslation } from "react-i18next";
import { translate } from "../core/translate";

type TTranslationStore = {
  t: (key: string, params?: Record<string, unknown>) => string;
  /** The page's language, which its texts are in: for what the page formats in it itself (Intl). */
  language: string;
};

/** One object for every render: given none, react-i18next makes one each time, and each time subscribes anew. */
const OPTIONS = {};
/** The t of each language the page has been in. */
const texts = new Map<string, TTranslationStore["t"]>();

/**
 * The text of a key in the page's language, and that language. The language itself is set by setLanguage alone; a
 * component that reads it renders again as it changes. t is the same function while the language is, and another in
 * another, so that what is made with it is made again just then. A t kept from before says the language of the moment
 * too: nerve may answer a change after the user has chosen another.
 */
export function useTranslation(): TTranslationStore {
  // No namespace arg — fallbackNS in the i18next config ensures all namespaces
  // are searched for any key. Passing NAMESPACES here would trigger concurrent
  // async loads per component, causing a re-render cascade.
  const { language } = useI18nextTranslation(undefined, OPTIONS).i18n;
  let t = texts.get(language);
  if (!t) texts.set(language, (t = (key, params) => translate(key, params)));
  return { t, language };
}
