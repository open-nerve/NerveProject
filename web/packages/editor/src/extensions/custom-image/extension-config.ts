/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { mergeAttributes } from "@tiptap/core";
import { Image as BaseImageExtension } from "@tiptap/extension-image";
import { v4 as uuid } from "uuid";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// extensions
import { imageLink, inItsLink } from "@/extensions/image/image-link";
import { stringAttribute } from "@/extensions/string-attribute";
// local imports
import { ECustomImageAttributeNames } from "./types";
import type {
  CustomImageExtensionOptions,
  TCustomImageAttributes,
  CustomImageExtensionType,
  CustomImageExtensionStorage,
  InsertImageComponentProps,
} from "./types";
import { DEFAULT_CUSTOM_IMAGE_ATTRIBUTES } from "./utils";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    [CORE_EXTENSIONS.CUSTOM_IMAGE]: {
      insertImageComponent: ({ file, pos, event }: InsertImageComponentProps) => ReturnType;
    };
  }
  interface Storage {
    [CORE_EXTENSIONS.CUSTOM_IMAGE]: CustomImageExtensionStorage;
  }
}

export const CustomImageExtensionConfig: CustomImageExtensionType = BaseImageExtension.extend<
  CustomImageExtensionOptions,
  CustomImageExtensionStorage
>({
  name: CORE_EXTENSIONS.CUSTOM_IMAGE,
  group: "block",
  atom: true,

  addAttributes() {
    const attributes = {
      ...this.parent?.(),
      ...Object.values(ECustomImageAttributeNames).reduce(
        (acc, value) => {
          acc[value] = {
            default: DEFAULT_CUSTOM_IMAGE_ATTRIBUTES[value],
          };
          return acc;
        },
        {} as Record<ECustomImageAttributeNames, { default: TCustomImageAttributes[ECustomImageAttributeNames] }>
      ),
      [ECustomImageAttributeNames.ID]: {
        default: DEFAULT_CUSTOM_IMAGE_ATTRIBUTES[ECustomImageAttributeNames.ID],
        // A file that the user picks goes to the image by its id. The editor gives one to each image it makes; an image
        // that an API client stored without a file has to get it here.
        parseHTML: (element: HTMLElement) =>
          element.getAttribute(ECustomImageAttributeNames.ID) ||
          (element.getAttribute(ECustomImageAttributeNames.SOURCE) ? null : uuid()),
      },
      [ECustomImageAttributeNames.SOURCE]: stringAttribute(ECustomImageAttributeNames.SOURCE),
      alt: stringAttribute("alt"),
      title: stringAttribute("title"),
      href: imageLink,
    };

    return attributes;
  },

  parseHTML() {
    return [
      {
        tag: "image-component",
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    return inItsLink(["image-component", mergeAttributes(HTMLAttributes)], node.attrs.href);
  },
});
