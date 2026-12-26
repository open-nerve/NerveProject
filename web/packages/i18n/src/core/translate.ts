/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { i18nInstance } from "./instance";

// Crash guard: i18next-icu unconditionally returns raw objects when t() is called
// with a branch (namespace-node) key, regardless of returnObjects:false. Without
// this wrapper, React unmounts the subtree with "Objects are not valid as a React
// child". Strings pass through; numbers/booleans are stringified; objects/null/
// undefined fall back to the key itself plus a dev-mode warning. Can be removed
// once t() gains key-level type safety (Phase 2 of the i18n roadmap).
export function coerceToString(key: string, value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.warn(
      `[i18n] Translation for key "${key}" is not a string (got ${
        value === null ? "null" : typeof value
      }). This is likely a missing key or a namespace-node lookup. Returning the key as fallback.`
    );
  }
  return key;
}

/**
 * The text of a key in the page's language, or in the language `lng` of params, for what draws without React. It is that
 * of the moment: what stays on the page asks again as the language changes (onLanguageChange). A component takes t from
 * useTranslation, which draws it again.
 */
export function translate(key: string, params?: Record<string, unknown>): string {
  return coerceToString(key, params === undefined ? i18nInstance.t(key) : i18nInstance.t(key, params));
}

/** Calls changed each time the page is in another language, its texts loaded, until the function returned is called. */
export function onLanguageChange(changed: () => void): () => void {
  // i18next takes away every listener that is the same function: this one is of this call alone.
  const listener = () => changed();
  i18nInstance.on("languageChanged", listener);
  return () => i18nInstance.off("languageChanged", listener);
}
