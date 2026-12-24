/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Attributes } from "@tiptap/core";
import { TaskItem } from "@tiptap/extension-task-item";
import { TaskList } from "@tiptap/extension-task-list";

// TipTap's task list, which also opens the one GitHub's Markdown renders to: classes instead of data attributes, and the
// state only on the checkbox. An API client stores that HTML, and as a plain list it would lose every item's state.

export const CustomTaskListExtension = TaskList.extend({
  parseHTML() {
    return [...(this.parent?.() ?? []), { tag: "ul.contains-task-list", priority: 51 }];
  },
});

export const CustomTaskItemExtension = TaskItem.extend({
  addAttributes() {
    const inherited: Attributes = this.parent?.() ?? {};
    return {
      ...inherited,
      checked: {
        ...inherited.checked,
        parseHTML: (item) =>
          item.hasAttribute("data-checked")
            ? inherited.checked.parseHTML?.(item)
            : item.querySelector("input")?.checked === true,
      },
    };
  },
  parseHTML() {
    return [...(this.parent?.() ?? []), { tag: "li.task-list-item", priority: 51 }];
  },
});
