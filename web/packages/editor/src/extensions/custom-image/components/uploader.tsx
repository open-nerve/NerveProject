/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */
import { useRef } from "react";
import { useTranslation } from "@nerve/i18n";
import { CONTROL_TAB_INDEX } from "@/extensions/block-controls";
import { ACCEPTED_IMAGE_MIME_TYPES } from "@/constants/config";
import { imageInputError, validateImages } from "../input";
import { insertFilesSafely } from "@/plugins/drop";
import type { CustomImageNodeViewProps } from "./node-view";
import type { ImageTransferPhase } from "@/types";
import type { useImageTransfer } from "./use-image-transfer";
const PHASES: Record<ImageTransferPhase, string> = {
  queued: "editor.image.queued",
  preparing: "editor.image.preparing",
  uploading: "editor.image.uploading",
  confirming: "editor.image.confirming",
};
type Props = CustomImageNodeViewProps & { transfer: ReturnType<typeof useImageTransfer>; available: boolean };
export function CustomImageUploader({ editor, extension, getPos, transfer, available }: Props) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const canWrite = available && editor.isEditable && !!extension.options.images?.write;
  const select = (files: File[]) => {
    if (!canWrite) return;
    const error = validateImages(files, extension.options.images!.write!.maxBytes);
    imageInputError(editor, error);
    if (error) return;
    transfer.upload(files[0]!);
    const pos = getPos();
    if (files.length > 1 && pos !== undefined)
      insertFilesSafely({ editor, event: "drop", files: files.slice(1), initialPos: pos + 1 });
  };
  return (
    <div
      className="image-upload-component rounded-lg border border-dashed border-subtle bg-layer-3 p-3"
      contentEditable={false}
    >
      <p role={transfer.error ? "alert" : "status"} aria-live="polite">
        {t(
          transfer.phase
            ? PHASES[transfer.phase]
            : (transfer.error ??
                (canWrite
                  ? transfer.cancelled
                    ? "editor.image.cancelled"
                    : "editor.image.select"
                  : "content_files.image.unavailable"))
        )}
      </p>
      {transfer.failed && transfer.copied && <p>{t("editor.image.copy_unknown")}</p>}
      {canWrite && (
        <div className="flex gap-2">
          <button type="button" tabIndex={CONTROL_TAB_INDEX} onClick={() => input.current?.click()}>
            {t("editor.image.select")}
          </button>
          <input
            ref={input}
            hidden
            aria-label={t("editor.image.select")}
            type="file"
            accept={ACCEPTED_IMAGE_MIME_TYPES.join(",")}
            multiple
            onChange={(event) => {
              select(Array.from(event.target.files ?? []));
              event.target.value = "";
            }}
          />
          {transfer.failed && (
            <button type="button" tabIndex={CONTROL_TAB_INDEX} onClick={transfer.retry}>
              {t("common.retry")}
            </button>
          )}
          {(transfer.phase || transfer.failed) && (
            <button type="button" tabIndex={CONTROL_TAB_INDEX} onClick={transfer.cancel}>
              {t("common.cancel")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
