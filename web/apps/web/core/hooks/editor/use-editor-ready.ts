/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback } from "react";
import type { EditorRefApi } from "@nerve/editor";
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";

/**
 * Whether a form may be saved, or closed, as its editor is now; if not, a toast says what the user waits for: the
 * editor, which is loaded apart from the page and holds nothing to lose until then, or an image that is unfinished.
 */
export function useEditorReady(): (editor: EditorRefApi | null, to: "save" | "close") => boolean {
  const { t } = useTranslation();
  return useCallback(
    (editor, to) => {
      if (editor ? editor.isEditorReadyToDiscard() : to === "close") return true;
      const waits = to === "save" ? "content_files.image.unfinished" : "content_files.image.unfinished_on_close";
      const message = t(editor ? waits : "content_files.editor_loading");
      setToast({ type: TOAST_TYPE.ERROR, title: t("toast.error"), message });
      return false;
    },
    [t]
  );
}
