/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// A stand-in for @nerve/i18n in every test (fake-environment.ts): a text is its key, so a test reads the keys a page
// shows. The language never changes. A test of the texts themselves takes the real one back (vi.unmock); one of the
// values a text is given takes fake-i18n-values.ts.

export const translate = (key: string) => key;

/** t is one function, as the app's is while the language stays. */
export function useTranslation() {
  return { t: translate };
}

export const onLanguageChange = () => () => {};
