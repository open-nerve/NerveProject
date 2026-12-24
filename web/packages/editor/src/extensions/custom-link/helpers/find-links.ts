/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { find } from "linkifyjs";
// helpers
import { isStorableHref } from "@/helpers/link-url";

/** The addresses in a text that become links by themselves. */
export const findLinks = (text: string) => find(text).filter((link) => link.isLink && isStorableHref(link.href));
