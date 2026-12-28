/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { RefObject } from "react";
import type { EditorRefApi } from "@nerve/editor";

/**
 * Puts html in the place of an editor's content, for a layout effect: the editor draws its images with flushSync, which
 * React refuses in a commit. A microtask runs once the commit is done, before it is painted and before anything the user
 * does next. The ref is read only then: the editor may be another by then, built of what the last render had, and one
 * not built yet, which has no ref, will read html itself.
 */
export const setValueAfterCommit = (editorRef: RefObject<EditorRefApi | null>, html: string) =>
  queueMicrotask(() => editorRef.current?.setEditorValue(html, false));
