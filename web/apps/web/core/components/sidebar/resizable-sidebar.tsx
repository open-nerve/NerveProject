/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Dispatch, ReactElement, SetStateAction } from "react";
import React, { useCallback, useEffect, useState, useRef } from "react";
// helpers
import { useTranslation } from "@nerve/i18n";
import { cn } from "@nerve/utils";
import { OutOfReach } from "@/components/common/out-of-reach";

interface ResizableSidebarProps {
  isCollapsed?: boolean;
  /** Whether it lies over the page, which keeps its whole width, rather than beside it. */
  isOverPage: boolean;
  width: number;
  setWidth: Dispatch<SetStateAction<number>>;
  minWidth?: number;
  maxWidth?: number;
  toggleCollapsed: () => void;
  /** Takes the width the user has dragged it to, once they let go of it. */
  onResized?: (width: number) => void;
  className?: string;
  children?: ReactElement;
}

export function ResizableSidebar({
  isCollapsed = false,
  isOverPage,
  toggleCollapsed,
  width,
  setWidth,
  onResized,
  minWidth = 236,
  maxWidth = 350,
  className = "",
  children,
}: ResizableSidebarProps) {
  // states
  const [isResizing, setIsResizing] = useState(false);
  // refs
  const initialWidthRef = useRef<number>(0);
  const initialMouseXRef = useRef<number>(0);
  // hooks
  const { t } = useTranslation();
  // handlers
  const widthAt = useCallback(
    (e: MouseEvent) =>
      Math.min(Math.max(initialWidthRef.current + e.clientX - initialMouseXRef.current, minWidth), maxWidth),
    [minWidth, maxWidth]
  );
  const handleResize = useCallback((e: MouseEvent) => setWidth(widthAt(e)), [setWidth, widthAt]);

  const startResizing = useCallback(
    (e: React.MouseEvent) => {
      setIsResizing(true);
      initialWidthRef.current = width;
      initialMouseXRef.current = e.clientX;
    },
    [width]
  );

  const stopResizing = useCallback(
    (e: MouseEvent) => {
      setIsResizing(false);
      onResized?.(widthAt(e));
    },
    [onResized, widthAt]
  );

  // Set up event listeners for resizing
  useEffect(() => {
    if (isResizing) {
      document.addEventListener("mousemove", handleResize);
      document.addEventListener("mouseup", stopResizing);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    }

    return () => {
      document.removeEventListener("mousemove", handleResize);
      document.removeEventListener("mouseup", stopResizing);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isResizing, handleResize, stopResizing]);

  return (
    // collapsed, it shows nothing: none of its controls is the keyboard's or assistive technology's
    <OutOfReach when={isCollapsed}>
      <div
        id="main-sidebar"
        className={cn(
          "h-full border-r border-subtle bg-surface-1",
          !isResizing && "transition-all duration-300 ease-in-out",
          // open, not translated at all: even by 0, it would hold its menus, which are fixed, as the window does, and they
          // would open away from their buttons
          isCollapsed ? "w-0 translate-x-[-100%] opacity-0" : "translate-none opacity-100",
          // above the scrim, which comes before it and is of the same z (_sidebar.tsx)
          isOverPage ? "absolute z-[28]" : "z-20",
          className
        )}
        style={{
          width: `${isCollapsed ? 0 : width}px`,
          minWidth: `${isCollapsed ? 0 : width}px`,
          maxWidth: `${isCollapsed ? 0 : width}px`,
        }}
        role="complementary"
        aria-label={t("aria_labels.sidebar.main")}
        // a press in it is none outside what closes at one: the extended sidebar beside it, a search open on the page
        data-prevent-outside-click
      >
        <aside className="group/sidebar relative flex h-full w-full flex-col overflow-hidden bg-surface-1 pt-3">
          {children}

          {/* Resize Handle */}
          <div
            className={cn(
              "absolute z-[20] h-full w-1 cursor-ew-resize transition-all duration-200",
              !isResizing && "hover:bg-surface-2",
              isResizing && "w-1.5 bg-layer-1",
              "top-0 right-0"
            )}
            // onDoubleClick toggle sidebar
            onDoubleClick={() => toggleCollapsed()}
            onMouseDown={(e) => startResizing(e)}
            role="separator"
            aria-label={t("aria_labels.sidebar.resize")}
          />
        </aside>
      </div>
    </OutOfReach>
  );
}
