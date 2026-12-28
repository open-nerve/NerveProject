/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
// helpers
import { isStorableHref } from "@/helpers/link-url";
// local imports
import { LINK_ATTRIBUTES } from "../link-attributes";

/** Opens the link that was clicked on, and says whether there was one. */
const open = (view: EditorView, event: MouseEvent, selector: string, hrefOf: (link: HTMLElement) => string) => {
  // Where nothing is edited, the browser itself opens the link that is clicked on.
  if (event.button !== 0 || !view.editable) {
    return false;
  }

  // What was clicked on may be out of the page by now: an earlier handler of this click can have redrawn it.
  const link = event.target instanceof Element ? event.target.closest<HTMLElement>(selector) : null;

  // Defence in depth: catches any dangerous URI that slipped past the editor's parse- and render-time guards
  // (GHSA-v2vv-7wq3-8w2j).
  if (!link || !view.dom.contains(link) || !isStorableHref(hrefOf(link))) {
    return false;
  }

  window.open(hrefOf(link), LINK_ATTRIBUTES.target, "noopener,noreferrer");

  return true;
};

export function clickHandler(): Plugin {
  return new Plugin({
    key: new PluginKey("handleClickLink"),
    props: {
      handleClick: (view, _pos, event) => open(view, event, "a", (link) => (link as HTMLAnchorElement).href),
      handleDOMEvents: {
        // An image selects itself where it is pressed (ImageLink), and ProseMirror hears nothing of that. To select it is
        // what most clicks on one are for, so that its link takes the key that opens links elsewhere.
        click: (view, event) =>
          (event.metaKey || event.ctrlKey) && open(view, event, "[data-href]", (link) => link.dataset.href ?? ""),
      },
    },
  });
}
