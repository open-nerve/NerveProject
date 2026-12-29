/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
import { cn } from "@nerve/utils";
import { OutOfReach } from "@/components/common/out-of-reach";
import { useAppTheme } from "@/hooks/store/use-app-theme";
import useKeypress from "@/hooks/use-keypress";
import { isFocusStranded } from "@/lib/focus";
import { isInOverlay } from "@/lib/power-k/shortcut-handler";

type Props = {
  children: ReactNode;
  /** What the panel shows, while it is open. */
  panel: ReactNode;
  /** What the panel is of. */
  label: string | undefined;
  /** Which one it is of, where another may take its place while it is open. */
  of?: string | null;
  className: string;
  style?: CSSProperties;
  close: () => void;
};

/**
 * A page's body with a panel at its right: a cycle's or a module's progress, a person's card. As it closes with the
 * focus in it, what had that as it opened has it again. On a narrow window the panel lies over the body, as the app's
 * sidebar does over a page (_sidebar.tsx): the body is no one's to reach, the panel takes the focus as it opens, and a
 * press beside it, or Escape, closes it and nothing else.
 */
export const PageWithPanel = observer(function PageWithPanel(props: Props) {
  const { children, panel, label, of, className, style, close } = props;
  const { t } = useTranslation();
  const { isWindowNarrow } = useAppTheme();
  const ref = useRef<HTMLDivElement>(null);
  const isOpen = !!panel;
  const isOver = isWindowNarrow && isOpen;
  // what had the focus outside the panel as it opened, or came over the body
  const opener = useRef<Element | null>(null);

  useLayoutEffect(() => {
    if (!isOpen) return;
    if (!ref.current?.contains(document.activeElement)) {
      opener.current = document.activeElement;
      if (isOver) ref.current?.focus();
    }
    return () => {
      // once the body is in reach again
      queueMicrotask(() => {
        const before = opener.current;
        if (isFocusStranded() && before instanceof HTMLElement && before.isConnected) before.focus();
      });
    };
  }, [isOpen, isOver, of]);

  useKeypress("Escape", (event) => {
    if (!isOver || event.defaultPrevented || isInOverlay(event.target)) return;
    event.preventDefault();
    close();
  });

  return (
    <div className="relative flex size-full">
      <OutOfReach when={isOver}>{children}</OutOfReach>
      {isOver && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={t("aria_labels.close_details")}
          className="absolute inset-0 z-13 animate-fade-in cursor-default bg-backdrop"
          onClick={close}
        />
      )}
      {panel && (
        <div
          ref={ref}
          role="region"
          aria-label={label}
          tabIndex={-1}
          // room at its top, where PanelClose stays: a control that Tab scrolls to is not under that
          className={cn("scroll-pt-12 outline-none", className)}
          style={style}
        >
          {panel}
        </div>
      )}
    </div>
  );
});
