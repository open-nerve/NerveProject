/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Plugin, PluginKey } from "@tiptap/pm/state";
// helpers
import { isStorableHref } from "@/helpers/link-url";

export function clickHandler(): Plugin {
  return new Plugin({
    key: new PluginKey("handleClickLink"),
    props: {
      handleClick: (view, _pos, event) => {
        // Where nothing is edited, the browser itself opens the link that is clicked on.
        if (event.button !== 0 || !view.editable) {
          return false;
        }

        let a = event.target as HTMLElement;
        const els: HTMLElement[] = [];

        while (a?.nodeName !== "DIV") {
          els.push(a);
          a = a?.parentNode as HTMLElement;
        }

        const link = els.find((value) => value.nodeName === "A") as HTMLAnchorElement | undefined;

        // Defence in depth: catches any dangerous URI that slipped past the editor's parse- and render-time guards
        // (GHSA-v2vv-7wq3-8w2j).
        if (!link || !isStorableHref(link.href)) {
          return false;
        }

        window.open(link.href, link.target, "noopener,noreferrer");

        return true;
      },
    },
  });
}
