/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Plugin } from "@tiptap/pm/state";
import type { NodeView } from "@tiptap/pm/view";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { useTranslation } from "@nerve/i18n";
import { CORE_EXTENSIONS } from "@/constants/extension";
import { ImageExtensionConfig } from "./extension-config";
import { ImageLink } from "./image-link";
function LegacyImage({ editor, node }: NodeViewProps) {
  const { t } = useTranslation();
  return (
    <NodeViewWrapper>
      <ImageLink editor={editor} href={node.attrs.href}>
        <span>{t("content_files.image.unavailable")}</span>
      </ImageLink>
    </NodeViewWrapper>
  );
}

/**
 * The image as long as React does not draw it. A node without a view is drawn as its HTML: an <img> with an address,
 * made in the page's document, which the browser asks for whether or not the element is ever put in the page.
 */
const blank = (): NodeView => ({ dom: document.createElement("div") });

/**
 * For the view itself. TipTap has it draw the document before it gives it the node views of the extensions, and once
 * more when it takes them away as the editor is unmounted.
 */
export const blankImages = [new Plugin({ props: { nodeViews: { [CORE_EXTENSIONS.IMAGE]: blank } } })];

export function ImageExtension() {
  return ImageExtensionConfig.extend({
    addNodeView() {
      const draw = ReactNodeViewRenderer(LegacyImage);
      return (props) => {
        // without a dom until the editor is mounted
        const view = draw(props);
        return view.dom ? view : blank();
      };
    },
  });
}
