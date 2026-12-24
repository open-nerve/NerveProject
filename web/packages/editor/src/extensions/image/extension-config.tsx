/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Image as BaseImageExtension } from "@tiptap/extension-image";
// extensions
import { stringAttribute } from "@/extensions/string-attribute";

// The first thing in the paragraph, layout whitespace aside, is one of the editor's image nodes.
const startsWithImage = (paragraph: HTMLElement) => {
  const first = Array.from(paragraph.childNodes).find(
    (child) => child.nodeType === Node.ELEMENT_NODE || child.textContent?.trim()
  );
  return first instanceof Element && first.matches("img,image-component");
};

export const ImageExtensionConfig = BaseImageExtension.extend({
  parseHTML() {
    return [
      ...(this.parent?.() ?? []),
      // Other writers put an image in a paragraph; here it is a block of its own. Reading that paragraph as one would
      // leave it behind, empty, above the image.
      { tag: "p", priority: 51, skip: true, getAttrs: (paragraph) => (startsWithImage(paragraph) ? null : false) },
    ];
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      src: stringAttribute("src"),
      alt: stringAttribute("alt"),
      title: stringAttribute("title"),
      width: {
        default: "35%",
      },
      height: {
        default: null,
      },
      aspectRatio: {
        default: null,
      },
      alignment: {
        default: "left",
      },
    };
  },
});
