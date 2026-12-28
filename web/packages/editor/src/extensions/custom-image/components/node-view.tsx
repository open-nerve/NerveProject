/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { useTranslation } from "@nerve/i18n";
import { controlTabIndex } from "@/extensions/block-controls";
import type { CustomImageExtensionType, TCustomImageAttributes } from "../types";
import { isImageID } from "../input";
import { CustomImageBlock } from "./block";
import { getImageFrameClass, getKnownImageSize, IMAGE_PLACE_CLASS } from "../utils";
import { CustomImageUploader } from "./uploader";
import { useImageRead } from "./use-image-read";
import { useImageTransfer } from "./use-image-transfer";
export const IMAGE_NODE_CLASS = "mx-0 my-2 p-0";

export type CustomImageNodeViewProps = Omit<NodeViewProps, "extension" | "updateAttributes"> & {
  extension: CustomImageExtensionType;
  node: NodeViewProps["node"] & { attrs: TCustomImageAttributes };
  updateAttributes: (attrs: Partial<TCustomImageAttributes>) => void;
};
export function CustomImageNodeView(props: CustomImageNodeViewProps) {
  const { t } = useTranslation();
  const { editor, extension, node } = props;
  const images = extension.options.images;
  const { read, snapshot, available } = useImageRead(images, node.attrs.src);
  const transfer = useImageTransfer(props);
  const size = getKnownImageSize(node.attrs);
  const current = () => !!images && !images.signal.aborted && read.getSnapshot() === snapshot;
  return (
    <NodeViewWrapper>
      <div className={IMAGE_NODE_CLASS} data-drag-handle>
        {available && snapshot.phase === "ready" ? (
          <CustomImageBlock
            key={snapshot.url}
            {...props}
            src={snapshot.url}
            loaded={() => {
              if (current()) read.loaded();
            }}
            failed={() => {
              if (current()) read.failed();
            }}
            download={(signal) => images!.download(node.attrs.src!, signal)}
          />
        ) : isImageID(node.attrs.src) && snapshot.phase === "loading" && size ? (
          <div contentEditable={false} role="status" className={getImageFrameClass(node.attrs.alignment)}>
            <div className={IMAGE_PLACE_CLASS} style={size}>
              {t("editor.image.loading")}
            </div>
          </div>
        ) : isImageID(node.attrs.src) ? (
          <div contentEditable={false} role={snapshot.phase === "error" ? "alert" : "status"}>
            {snapshot.phase === "error"
              ? t(snapshot.i18n_message)
              : snapshot.phase === "loading"
                ? t("editor.image.loading")
                : t("content_files.image.unavailable")}
            {available && snapshot.phase === "error" && (
              <button type="button" tabIndex={controlTabIndex(editor.isEditable)} onClick={read.retry}>
                {t("common.retry")}
              </button>
            )}
          </div>
        ) : (
          <CustomImageUploader {...props} transfer={transfer} available={available} />
        )}
      </div>
    </NodeViewWrapper>
  );
}
