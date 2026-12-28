/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { isEqual } from "lodash-es";

/** The words of a text, and its pictures. */
const contentOf = (html: string) => {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  return [body.textContent, ...[...body.querySelectorAll("[src]")].map((picture) => picture.getAttribute("src"))];
};

/**
 * Whether stored is the text sent as nerve writes it, which is seldom to the letter (it cleans what it stores) and always
 * has the same words and pictures. Asked where a change brought no answer: whether nerve has made it.
 */
export const isWrittenAs = (sent: unknown, stored: unknown): boolean =>
  sent === stored ||
  (typeof sent === "string" && typeof stored === "string" && isEqual(contentOf(sent), contentOf(stored)));
