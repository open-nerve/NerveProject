/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { find } from "linkifyjs";
// helpers
import { isStorableHref } from "@/helpers/link-url";

/** The addresses in a text that become links by themselves. */
export const findLinks = (text: string) => find(text).filter((link) => link.isLink && isStorableHref(link.href));

/** Those in its last word, which become links as a space or a new line comes behind it. */
export const findLinksAtEnd = (text: string) => {
  const word = text.split(" ").findLast(Boolean);
  if (!word) return [];
  const at = text.lastIndexOf(word);
  return findLinks(word).map(({ href, start, end }) => ({ href, from: at + start, to: at + end }));
};
