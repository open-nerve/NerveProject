/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { EditorRefApi, ToolbarMenuItem } from "@nerve/editor";

type Command = Parameters<EditorRefApi["executeMenuItemCommand"]>[0];

/** The editor's command of a toolbar's item: the pair of its key and its own props, which the item's type leaves untied. */
export const commandOf = (item: ToolbarMenuItem) => ({ itemKey: item.itemKey, ...item.extraProps }) as Command;
