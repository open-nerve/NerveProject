/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { ACCEPTED_IMAGE_MIME_TYPES } from "@/constants/config";
export type ImageInputError = "invalid" | "size" | "name" | "tooMany";
/** What each refusal says. */
export const IMAGE_INPUT_ERRORS: Record<ImageInputError, string> = {
  invalid: "editor.image.invalid",
  size: "editor.image.size",
  name: "editor.image.name",
  tooMany: "editor.image.too_many",
};
export const isImageID = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function validateImages(files: readonly File[], maxBytes: number): ImageInputError | undefined {
  if (files.length < 1) return "invalid";
  if (files.length > 10) return "tooMany";
  for (const file of files) {
    if (!ACCEPTED_IMAGE_MIME_TYPES.includes(file.type)) return "invalid";
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || file.size < 1 || file.size > maxBytes) return "size";
    if (!file.name || [...file.name].length > 255 || /[\p{Cc}/\\]/u.test(file.name)) return "name";
  }
  return undefined;
}
/**
 * Whether no image waits for a file that the user is giving it: one that he put in and has not chosen a file for, or one
 * whose file is on its way or did not get there. An image that the document was opened with and that has none waits for
 * nothing.
 */
export function imageDocumentReady(editor: Editor): boolean {
  const { fileMap, transfers } = editor.storage.imageComponent ?? {};
  let ready = true;
  editor.state.doc.descendants(({ type, attrs }) => {
    if (type.name !== "imageComponent" || isImageID(attrs.src)) return;
    const { phase, failed } = transfers?.state(attrs.id) ?? {};
    if (fileMap?.has(attrs.id) || phase || failed) ready = false;
  });
  return ready;
}
export function imageInputError(editor: Editor, error: ImageInputError | undefined): void {
  const storage = editor.storage.imageComponent;
  if (!storage || editor.isDestroyed) return;
  storage.inputError = error;
  editor.view.dispatch(editor.state.tr.setMeta("imageInputError", true));
}
