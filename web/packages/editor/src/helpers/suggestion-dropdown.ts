/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { ReactRenderer } from "@tiptap/react";
import type { SuggestionOptions, SuggestionProps } from "@tiptap/suggestion";
import type { ForwardRefExoticComponent } from "react";
// constants
import type { CORE_EXTENSIONS } from "@/constants/extension";
// local imports
import { updateFloatingUIFloaterPosition } from "./floating-ui";
import type { CommandListInstance } from "./tippy";

type Dropdown<Item, Choice, Props> = {
  extension: CORE_EXTENSIONS.EMOJI | CORE_EXTENSIONS.MENTION | CORE_EXTENSIONS.SLASH_COMMANDS;
  List: ForwardRefExoticComponent<Props>;
  /** what the list takes besides what TipTap passes, read again with each change of that */
  getProps?: (editor: Editor) => Omit<Props, keyof SuggestionProps<Item, Choice> | "onClose" | "ref">;
  onClose?: (editor: Editor) => void;
};

/**
 * A list to choose from, for the text that is typed behind a character such as @. It is closed when that text is left, with
 * Escape, with a click elsewhere, and when the focus goes elsewhere. In the last three cases TipTap goes on passing it the
 * keys as long as the caret is in that text, but they are the editor's again.
 */
export const suggestionDropdown =
  <Item, Choice, Props>({ extension, List, getProps, onClose }: Dropdown<Item, Choice, Props>) =>
  (): ReturnType<NonNullable<SuggestionOptions<Item, Choice>["render"]>> => {
    let open: { editor: Editor; list: ReactRenderer<CommandListInstance>; stopPlacing?: () => void } | null = null;

    // The focus goes on from the text by a key as well: to the command palette, which the list would lie over. With the text,
    // or with what is around it, it is not gone: a dialog has it when nothing has (keepFocusIn), as at a press beside the
    // rows, and in Safari at one on a row, which has yet to choose: a button gets no focus there.
    const closeIfLeft = (event: FocusEvent) => {
      const target = event.target as Node;
      if (!open || target.contains(open.editor.view.dom)) return;
      if (![open.editor.view.dom, open.list.element].some((one) => one.contains(target))) close();
    };

    const close = () => {
      if (!open) return;
      const { editor, list, stopPlacing } = open;
      open = null;
      document.removeEventListener("focusin", closeIfLeft);
      stopPlacing?.();
      list.element.remove();
      list.destroy();
      editor.commands.removeActiveDropbarExtension(extension);
      onClose?.(editor);
    };
    const place = ({ clientRect, editor }: SuggestionProps<Item, Choice>) => {
      if (!open || !clientRect) return;
      open.stopPlacing?.();
      open.stopPlacing = updateFloatingUIFloaterPosition(editor, open.list.element as HTMLElement).cleanup;
    };

    return {
      onStart: (props) => {
        const { editor } = props;
        const list = new ReactRenderer<CommandListInstance>(List as ForwardRefExoticComponent<object>, {
          props: { ...props, ...getProps?.(editor), onClose: close },
          editor,
          className: "fixed z-30",
        });
        open = { editor, list };
        document.addEventListener("focusin", closeIfLeft);
        editor.commands.addActiveDropbarExtension(extension);
        place(props);
      },
      onUpdate: (props) => {
        open?.list.updateProps({ ...props, ...getProps?.(props.editor) });
        place(props);
      },
      onKeyDown: ({ event }) => {
        if (!open) return false;
        if (event.key === "Escape") close();
        else if (!open.list.ref?.onKeyDown({ event })) {
          // Without anything to choose, Enter breaks the line, or sends the comment, which it only does with nothing open.
          // Tab may leave the editor.
          if (event.key === "Enter" || event.key === "Tab") close();
          return false;
        }
        event.stopPropagation();
        return true;
      },
      onExit: close,
    };
  };
