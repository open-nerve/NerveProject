/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Attributes } from "@tiptap/core";
import { TaskItem } from "@tiptap/extension-task-item";
import { TaskList } from "@tiptap/extension-task-list";
import type { NodeView } from "@tiptap/pm/view";
import { onLanguageChange, translate } from "@nerve/i18n";
// local imports
import { CONTROL_TAB_INDEX, isOnControl } from "./block-controls";

// TipTap's task list, which also opens the one that Markdown renders to: a plain list, whose tasks are the items that
// start with a checkbox. API clients store that HTML and web pages are copied as it, some with classes of their own and
// most with none; opened as a plain list it would lose the state of every item.

// the elements that show something without a text of theirs
const SHOWN = "input,br,hr,img,image-component,mention-component,ul,ol,table,pre,blockquote";

/** The checkbox that an item starts with, whatever paragraph or label holds it: nothing in the item shows before it. */
export const checkboxOf = (item: Element): HTMLInputElement | undefined => {
  const nodes = item.ownerDocument.createTreeWalker(item, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    if (node instanceof HTMLInputElement && node.type === "checkbox") return node;
    if (node instanceof Element ? node.matches(SHOWN) : node.textContent?.trim()) return undefined;
  }
  return undefined;
};

const isTask = (item: Element) => item.matches('[data-type="taskItem"]') || checkboxOf(item) !== undefined;

/**
 * No list of the editor holds both tasks and plain items. The parser splits a list with both by itself, but puts the
 * plain items after a task in a bullet list: those of a numbered list keep their numbers by being split here first. The
 * list keeps its first run of items of one kind, and each further run gets a list like it right after, which is where the
 * parser goes on.
 */
const splitByKind = (list: Element) => {
  let run = list;
  let tasks: boolean | undefined;
  let count = 0;
  // as they were: the list loses those that move
  for (const child of Array.from(list.childNodes)) {
    if (child instanceof HTMLLIElement) {
      const task = isTask(child);
      if (tasks !== undefined && task !== tasks) {
        const next = list.cloneNode() as Element;
        if (next instanceof HTMLOListElement) next.start += count;
        run.after(next);
        run = next;
      }
      tasks = task;
      count += 1;
    }
    if (run !== list) run.append(child);
  }
};

export const CustomTaskListExtension = TaskList.extend({
  parseHTML() {
    return [
      {
        tag: "ul,ol",
        // Before the rules of the plain lists: what is left to them is split already.
        priority: 51,
        getAttrs: (list) => {
          splitByKind(list);
          const first = list.querySelector(":scope > li");
          return first && isTask(first) ? null : false;
        },
      },
    ];
  },
});

/** What the checkbox of a task that says text is called. TipTap calls it in English, by what it said when it was drawn. */
export const taskName = (text: string) => translate(text ? "editor.task_item" : "editor.empty_task_item", { text });

export const CustomTaskItemExtension = TaskItem.extend({
  addAttributes() {
    const inherited: Attributes = this.parent?.() ?? {};
    return {
      ...inherited,
      checked: {
        ...inherited.checked,
        parseHTML: (item) =>
          item.hasAttribute("data-checked") ? inherited.checked.parseHTML?.(item) : checkboxOf(item)?.checked === true,
      },
    };
  },
  parseHTML() {
    return [{ tag: "li", priority: 51, getAttrs: (item) => (isTask(item) ? null : false) }];
  },
  addNodeView() {
    const draw = this.parent!()!;
    return (props) => {
      const view = draw(props) as Required<Pick<NodeView, "dom" | "contentDOM" | "update">>;
      const checkbox = (view.dom as HTMLElement).querySelector("input")!;
      if (props.editor.isEditable) checkbox.tabIndex = CONTROL_TAB_INDEX;
      let { node } = props;
      const name = () => {
        checkbox.ariaLabel = taskName(node.textContent);
      };
      name();
      // TipTap gives the editor the focus as the box changes, with the caret where it last was. That is the start of the
      // text, as long as it was nowhere: it goes to what the task says. By the keyboard, it is in that already.
      checkbox.addEventListener("click", () => {
        const { editor, getPos } = props;
        const pos = getPos();
        if (pos === undefined || !editor.isEditable || editor.view.hasFocus() || isOnControl(editor.state)) return;
        editor.commands.setTextSelection(pos + node.child(0).nodeSize);
      });
      // It ticks the box, as it presses any other control. The browser would submit the form around the editor.
      checkbox.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        if (!event.repeat) checkbox.click();
      });
      return {
        ...view,
        update: (updated, ...decorations) => {
          if (!view.update(updated, ...decorations)) return false;
          node = updated;
          name();
          return true;
        },
        // ProseMirror would read the item again from the page for a name that is no part of the document.
        ignoreMutation: ({ type, target }) => type === "attributes" && target === checkbox,
        destroy: onLanguageChange(name),
      };
    };
  },
});
