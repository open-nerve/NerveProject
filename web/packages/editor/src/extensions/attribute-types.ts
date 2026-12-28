/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Extension } from "@tiptap/core";
import { Fragment, Slice } from "@tiptap/pm/model";
import type { Mark, Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// local imports
import { ECalloutAttributeNames } from "./callout/types";
import { isLanguage } from "./code/code-block";
import { isColor } from "./color-attribute";
import { IMAGE_ALIGNMENT_OPTIONS } from "./custom-image/utils";
import { isInlineTag } from "./inline-tag";
import { TEXT_ALIGNMENTS } from "./text-align";

type Check = (value: unknown) => boolean;

const orNone =
  (check: Check): Check =>
  (value) =>
    value === null || check(value);
const oneOf =
  (values: readonly unknown[]): Check =>
  (value) =>
    values.includes(value);
const upTo =
  (most: number): Check =>
  (value) =>
    Number.isInteger(value) && Number(value) > 0 && Number(value) <= most;
const text = orNone((value) => typeof value === "string");
const flag: Check = (value) => typeof value === "boolean";
const integer: Check = Number.isInteger;
const size: Check = (value) => text(value) || Number.isFinite(value);
const widths = orNone((value) => Array.isArray(value) && value.every(Number.isFinite));
const color = orNone(isColor);
const textAlign = orNone(oneOf(TEXT_ALIGNMENTS));

// as many as the server lets a cell span (maxColspan and maxRowspan in the issue module's content adapter)
const cell = { colspan: upTo(100), rowspan: upTo(65534), colwidth: widths, background: color };
const image = {
  src: text,
  alt: text,
  title: text,
  width: size,
  height: size,
  aspectRatio: size,
  alignment: oneOf(IMAGE_ALIGNMENT_OPTIONS.map(({ value }) => value)),
  href: text,
};

/**
 * What each attribute of each node and mark may be: which values, where it is written into a style or names an element,
 * and of which type otherwise. TipTap 2 has no place for it where an attribute is declared.
 */
export const ATTRIBUTE_TYPES: Record<string, Record<string, Check>> = {
  [CORE_EXTENSIONS.PARAGRAPH]: { textAlign },
  [CORE_EXTENSIONS.HEADING]: { textAlign, level: upTo(6) },
  [CORE_EXTENSIONS.BULLET_LIST]: { tight: flag },
  [CORE_EXTENSIONS.ORDERED_LIST]: { tight: flag, start: integer, type: text },
  [CORE_EXTENSIONS.TASK_ITEM]: { checked: flag },
  [CORE_EXTENSIONS.CODE_BLOCK]: { language: orNone(isLanguage) },
  [CORE_EXTENSIONS.TABLE_ROW]: { background: color, textColor: color },
  [CORE_EXTENSIONS.TABLE_HEADER]: cell,
  [CORE_EXTENSIONS.TABLE_CELL]: { ...cell, textColor: color },
  [CORE_EXTENSIONS.CALLOUT]: Object.fromEntries(
    Object.values(ECalloutAttributeNames).map((name) => [name, (value) => value === undefined || text(value)])
  ),
  [CORE_EXTENSIONS.IMAGE]: image,
  [CORE_EXTENSIONS.CUSTOM_IMAGE]: { ...image, id: text, status: text },
  [CORE_EXTENSIONS.MENTION]: { id: text, entity_identifier: text, entity_name: text },
  [CORE_EXTENSIONS.EMOJI]: { name: text },
  [CORE_EXTENSIONS.CUSTOM_LINK]: { href: text },
  [CORE_EXTENSIONS.CUSTOM_COLOR]: { color, backgroundColor: color },
  [CORE_EXTENSIONS.INLINE_TAG]: { tag: orNone(isInlineTag), title: text, level: integer },
};

/** The attributes that are what they may be. A node or a mark that is made of these has the default for the others. */
const fitting = ({ type, attrs }: Node | Mark) =>
  Object.fromEntries(Object.entries(attrs).filter(([name, value]) => ATTRIBUTE_TYPES[type.name]?.[name]?.(value)));

const withTypes = (content: Fragment): Fragment =>
  Fragment.from(
    content.content.map((node) => {
      const marks = node.marks.map((mark) => mark.type.create(fitting(mark)));
      return node.isText ? node.mark(marks) : node.type.create(fitting(node), withTypes(node.content), marks);
    })
  );

export const withAttributeTypes = ({ content, openStart, openEnd }: Slice): Slice =>
  new Slice(withTypes(content), openStart, openEnd);

/**
 * Gives what is pasted the default for each attribute that is not what it may be: a page may say colspan="all", and
 * another editor may call the same nodes and attributes by the same names and have other values in them.
 */
export const AttributeTypesExtension = Extension.create({
  name: "attributeTypes",

  addProseMirrorPlugins: () => [
    new Plugin({ key: new PluginKey("attributeTypes"), props: { transformPasted: withAttributeTypes } }),
  ],
});
