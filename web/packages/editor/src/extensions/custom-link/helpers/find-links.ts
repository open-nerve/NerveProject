/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Node } from "@tiptap/pm/model";
import { find } from "linkifyjs";
// helpers
import { isStorableHref } from "@/helpers/link-url";

/** The addresses in a text that become links by themselves. */
export const findLinks = (text: string) => find(text).filter((link) => link.isLink && isStorableHref(link.href));

/** Whether an address in the document is inline code, all or part of it: it is code then, and no link by itself. */
export const isInCode = (doc: Node, from: number, to: number) => doc.rangeHasMark(from, to, doc.type.schema.marks.code);
