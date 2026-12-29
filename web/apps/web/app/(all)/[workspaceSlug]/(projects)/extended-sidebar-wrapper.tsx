/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React, { useCallback, useEffect } from "react";
import { observer } from "mobx-react";
// nerve imports
import { EXTENDED_SIDEBAR_WIDTH, SIDEBAR_WIDTH } from "@nerve/constants";
import { useLocalStorage } from "@nerve/hooks";
import { cn } from "@nerve/utils";
import { OutOfReach } from "@/components/common/out-of-reach";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
import { isWithin, usePressOutside } from "@/hooks/use-press-outside";

type Props = {
  className?: string;
  children: React.ReactNode;
  extendedSidebarRef: React.RefObject<HTMLDivElement | null>;
  isExtendedSidebarOpened: boolean;
  handleClose: () => void;
  id: string;
  /** The id of the button that opens and closes it: a press on that is not one outside. */
  toggleId: string;
};

export const ExtendedSidebarWrapper = observer(function ExtendedSidebarWrapper(props: Props) {
  const { className, children, extendedSidebarRef, isExtendedSidebarOpened, handleClose, id, toggleId } = props;
  // store hooks
  const { isWindowNarrow, sidebarCollapsed } = useAppTheme();
  // local storage
  const { storedValue } = useLocalStorage("sidebarWidth", SIDEBAR_WIDTH);
  // derived values: it goes with the sidebar beside it, at once, not as the effect below closes it
  const isShown = isExtendedSidebarOpened && !sidebarCollapsed;

  const spares = useCallback(
    (target: HTMLElement) => !!target.closest("[data-prevent-outside-click]") || isWithin(target, toggleId),
    [toggleId]
  );
  usePressOutside(extendedSidebarRef, handleClose, spares);

  useEffect(() => {
    if (sidebarCollapsed) {
      handleClose();
    }
  }, [sidebarCollapsed, handleClose]);

  return (
    // hidden, it keeps nothing of the focus: the sidebar's toggle takes that (focusSidebarToggle)
    <OutOfReach when={!isShown}>
      <div
        id={id}
        ref={extendedSidebarRef}
        className={cn(
          "shadow-sm absolute flex h-full transform flex-col border-r border-subtle bg-surface-1 p-4 py-2 transition-all duration-300 ease-in-out",
          // on a narrow window above the scrim, as the sidebar beside it is (_sidebar.tsx)
          isWindowNarrow ? "z-[28]" : "z-[21]",
          {
            "opacity-100": isShown,
            "hidden opacity-0": !isShown,
          },
          className
        )}
        style={{
          left: `${storedValue ?? SIDEBAR_WIDTH}px`,
          width: `${EXTENDED_SIDEBAR_WIDTH}px`,
        }}
      >
        {children}
      </div>
    </OutOfReach>
  );
});
