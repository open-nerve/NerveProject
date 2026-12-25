/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Extension } from "@tiptap/core";
import { Fragment, Slice } from "@tiptap/pm/model";
import type { Mark, Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// local imports
import { ECalloutAttributeNames } from "./callout/types";

type Check = (value: unknown) => boolean;

const text: Check = (value) => value === null || typeof value === "string";
const flag: Check = (value) => typeof value === "boolean";
const integer: Check = Number.isInteger;
const span: Check = (value) => Number.isInteger(value) && Number(value) > 0;
const size: Check = (value) => text(value) || Number.isFinite(value);
const widths: Check = (value) => value === null || (Array.isArray(value) && value.every(Number.isFinite));

const cell = { colspan: span, rowspan: span, colwidth: widths, background: text };
const image = { src: text, alt: text, title: text, width: size, height: size, aspectRatio: size, alignment: text };

/** What each attribute of each node and mark may be. TipTap 2 has no place for it where an attribute is declared. */
export const ATTRIBUTE_TYPES: Record<string, Record<string, Check>> = {
  [CORE_EXTENSIONS.PARAGRAPH]: { textAlign: text },
  [CORE_EXTENSIONS.HEADING]: { textAlign: text, level: integer },
  [CORE_EXTENSIONS.BULLET_LIST]: { tight: flag },
  [CORE_EXTENSIONS.ORDERED_LIST]: { tight: flag, start: integer, type: text },
  [CORE_EXTENSIONS.TASK_ITEM]: { checked: flag },
  [CORE_EXTENSIONS.CODE_BLOCK]: { language: text },
  [CORE_EXTENSIONS.TABLE_ROW]: { background: text, textColor: text },
  [CORE_EXTENSIONS.TABLE_HEADER]: cell,
  [CORE_EXTENSIONS.TABLE_CELL]: { ...cell, textColor: text },
  [CORE_EXTENSIONS.CALLOUT]: Object.fromEntries(
    Object.values(ECalloutAttributeNames).map((name) => [name, (value) => value === undefined || text(value)])
  ),
  [CORE_EXTENSIONS.IMAGE]: image,
  [CORE_EXTENSIONS.CUSTOM_IMAGE]: { ...image, id: text, status: text },
  [CORE_EXTENSIONS.MENTION]: { id: text, entity_identifier: text, entity_name: text },
  [CORE_EXTENSIONS.EMOJI]: { name: text },
  [CORE_EXTENSIONS.CUSTOM_LINK]: { href: text },
  [CORE_EXTENSIONS.CUSTOM_COLOR]: { color: text, backgroundColor: text },
  [CORE_EXTENSIONS.INLINE_TAG]: { tag: text, title: text, level: integer },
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

  // before the other plugins read the attributes
  priority: 1001,

  addProseMirrorPlugins: () => [
    new Plugin({ key: new PluginKey("attributeTypes"), props: { transformPasted: withAttributeTypes } }),
  ],
});
