/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Editor } from "@tiptap/core";
import { Fragment, Slice } from "@tiptap/pm/model";
import type { MarkType } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// local imports
import { findLinks } from "./find-links";

type PasteHandlerOptions = {
  editor: Editor;
  type: MarkType;
};

/**
 * What Word, Excel or a page underlines because it is a link, it underlines here as a link. The mark would show once the
 * link is taken off.
 */
const withoutUnderlinedLinks = (content: Fragment, link: MarkType): Fragment =>
  Fragment.from(
    content.content.map((node) =>
      link.isInSet(node.marks)
        ? node.mark(link.schema.marks[CORE_EXTENSIONS.UNDERLINE].removeFromSet(node.marks))
        : node.copy(withoutUnderlinedLinks(node.content, link))
    )
  );

export function pasteHandler(options: PasteHandlerOptions): Plugin {
  return new Plugin({
    key: new PluginKey("handlePasteLink"),
    props: {
      transformPasted: ({ content, openStart, openEnd }) =>
        new Slice(withoutUnderlinedLinks(content, options.type), openStart, openEnd),
      handlePaste: (view, _event, slice) => {
        const { state } = view;
        const { selection } = state;
        const { empty } = selection;

        if (empty) {
          return false;
        }

        let textContent = "";

        slice.content.forEach((node) => {
          textContent += node.textContent;
        });

        const link = findLinks(textContent).find((item) => item.value === textContent);

        if (!textContent || !link) {
          return false;
        }

        options.editor.commands.setMark(options.type, {
          href: link.href,
        });

        return true;
      },
    },
  });
}
