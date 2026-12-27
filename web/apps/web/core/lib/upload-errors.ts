/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { UploadFailure } from "./asset-upload";
import { errorMessageKey } from "./error-messages";

/** Why a file chosen is not sent. */
export class FileSelectionError extends Error {
  constructor(readonly kind: "type" | "size" | "name" | "unavailable") {
    super(`File selection ${kind}`);
    this.name = "FileSelectionError";
  }
}

/** Where a picker's words are, among them its errors': those of a choice, of a drop and of the transfer. */
export type UploadWords = "image_upload" | "content_files";

/** Why an upload has come to nothing, in the picker's words, or in those of nerve's refusals. */
export function uploadErrorKey(words: UploadWords, error: unknown): string {
  if (error instanceof FileSelectionError || error instanceof UploadFailure) return `${words}.errors.${error.kind}`;
  return errorMessageKey(error);
}
