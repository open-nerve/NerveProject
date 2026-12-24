/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useLayoutEffect, useRef, type RefObject } from "react";
import type { EditorRefApi } from "@nerve/editor";

/**
 * Keeps a read-only editor on html, what it was given as its initialValue: it reads that only as it is built, and what
 * is stored can change while it is drawn. The content changes within the editor, so that the images and the mentions
 * that stay in it are neither drawn nor read again, as they would be by an editor built anew.
 */
export function useReadOnlyContent(editorRef: RefObject<EditorRefApi | null>, html: string | undefined) {
  // The first is what the editor is built from: putting it there again would only read every comment of a list twice.
  const shown = useRef(html);
  useLayoutEffect(() => {
    if (html === undefined || shown.current === html) return;
    shown.current = html;
    // Once this commit is done, and before it is painted: the editor draws its images with flushSync, which React
    // refuses in the commit. An editor not built yet has no ref, and will read html itself.
    queueMicrotask(() => editorRef.current?.setEditorValue(html, false));
  }, [editorRef, html]);
}
