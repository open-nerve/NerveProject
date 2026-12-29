/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Element, ElementContent, Parents } from "hast";
import type { Handle } from "hast-util-to-mdast";
// local imports
import { createTextNode } from "./common";
import type { TCustomComponentsMetaData } from "./types";

type TArgs = {
  metaData: TCustomComponentsMetaData;
};

export const parseCustomComponents = (args: TArgs): Record<string, Handle> => {
  const { metaData } = args;

  const getFileAssetDetails = (id: string) => metaData.file_assets.find((asset) => asset.id === id);

  return {
    "image-component": (_state, node, parent) => {
      const properties = node.properties || {};
      const src = String(properties.src ?? "");
      const fileAssetDetails = getFileAssetDetails(src);
      if (!src || !fileAssetDetails) {
        // a link without a text would be there for nobody
        const isInLink = parent?.type === "element" && parent.tagName === "a";
        return createTextNode(isInLink ? String(properties.alt || parent.properties.href) : "");
      }
      return { type: "image", alt: fileAssetDetails.name, url: fileAssetDetails.url };
    },
    img: (_state, node) => {
      const properties = node.properties || {};
      const src = String(properties.src ?? "");
      const alt = String(properties.alt ?? "");
      if (!src) return createTextNode("");
      return { type: "image", alt: alt || "Image", url: src };
    },
  };
};

/**
 * Puts in place of each mention the link to its person, or the bare name within another link, which cannot have one in
 * it. This comes before the conversion: a mention is an empty element, and white space between it and the end of a line
 * would be taken for some that is not seen.
 */
export const mentionsAsLinks = ({ user_mentions }: TCustomComponentsMetaData) => {
  const written = ({ properties }: Element, isInLink: boolean): ElementContent[] => {
    const user = user_mentions.find(({ id }) => id === properties.entity_identifier);
    if (!user) return [];
    const name: ElementContent = { type: "text", value: `@${user.display_name || "Unknown user"}` };
    return [isInLink ? name : { type: "element", tagName: "a", properties: { href: user.url }, children: [name] }];
  };
  const replaceIn = (parent: Parents, isInLink: boolean) => {
    parent.children = (parent.children as ElementContent[]).flatMap((node) => {
      if (node.type !== "element") return [node];
      if (node.tagName === "mention-component") return written(node, isInLink);
      replaceIn(node, isInLink || node.tagName === "a");
      return [node];
    });
  };
  return (tree: Parents) => replaceIn(tree, false);
};
