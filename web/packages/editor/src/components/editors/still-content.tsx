/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { cn } from "@nerve/utils";
// constants
import { DEFAULT_DISPLAY_CONFIG } from "@/constants/config";
// helpers
import { getEditorClassNames, getEditorContainerClassName } from "@/helpers/common";
import { drawStill } from "@/helpers/draw-still";
// props
import { TEXT_CLASS } from "@/props";
// types
import type { IEditorProps } from "@/types";

type Props = Pick<
  IEditorProps,
  "containerClassName" | "displayConfig" | "editorClassName" | "id" | "initialValue" | "mentionHandler"
> & {
  /** It is on the screen, and an editor may take its place. Another function is told anew. */
  onMayGo: () => void;
};

/**
 * What an editor shows of a text that is only read, without an editor: a list of hundreds of texts would build hundreds.
 * It can be searched, selected and linked to, and is as high as the editor that takes its place.
 */
export function StillContent(props: Props) {
  const {
    containerClassName,
    displayConfig = DEFAULT_DISPLAY_CONFIG,
    editorClassName,
    id,
    initialValue,
    mentionHandler,
    onMayGo,
  } = props;
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const unavailable = t("content_files.image.unavailable");
  const { isPartial, mentions, nodes } = useMemo(
    () => drawStill(initialValue, unavailable),
    [initialValue, unavailable]
  );
  useLayoutEffect(() => text.current!.replaceChildren(...nodes), [nodes]);

  useEffect(() => {
    const frame = container.current!;
    const ask = () => {
      // Its elements go as the editor comes, and with them the focus on a link, a selection, and the mark of what the
      // browser's own search has just gone to. While that one is open it has the focus, not the page.
      const { anchorNode, focusNode, isCollapsed } = getSelection()!;
      const isSelected = !isCollapsed && (frame.contains(anchorNode) || frame.contains(focusNode));
      if (!isSelected && !frame.contains(document.activeElement) && (isPartial || document.hasFocus())) onMayGo();
    };
    let whileSeen: AbortController | undefined;
    const observer = new IntersectionObserver((entries) => {
      whileSeen?.abort();
      if (!entries.at(-1)!.isIntersecting) return;
      whileSeen = new AbortController();
      const { signal } = whileSeen;
      window.addEventListener("focus", ask, { signal });
      document.addEventListener("focusin", ask, { signal });
      // to nowhere in the page: what it goes to next is not known before
      document.addEventListener("focusout", ({ relatedTarget }) => relatedTarget || ask(), { signal });
      document.addEventListener("selectionchange", ask, { signal });
      ask();
    });
    observer.observe(frame);
    return () => {
      observer.disconnect();
      whileSeen?.abort();
    };
  }, [isPartial, onMayGo]);

  return (
    <div
      ref={container}
      id={`editor-container-${id}`}
      className={getEditorContainerClassName(
        displayConfig,
        getEditorClassNames({ noBorder: true, borderOnFocus: false, containerClassName })
      )}
    >
      <div ref={text} contentEditable={false} className={cn("tiptap ProseMirror", TEXT_CLASS, editorClassName)} />
      {mentions.map(({ element, mention }, index) =>
        createPortal(mentionHandler.renderComponent(mention), element, String(index))
      )}
    </div>
  );
}
