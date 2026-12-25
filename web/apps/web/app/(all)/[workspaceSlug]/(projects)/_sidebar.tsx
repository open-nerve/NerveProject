/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import { useMatch } from "react-router";
import { SIDEBAR_WIDTH } from "@nerve/constants";
import { useLocalStorage, useOutsideClickDetector } from "@nerve/hooks";
// components
import { ResizableSidebar } from "@/components/sidebar/resizable-sidebar";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
import useSize from "@/hooks/use-window-size";
// local imports
import { ExtendedProjectSidebar } from "./extended-project-sidebar";
import { AppSidebar } from "./sidebar";

/** The sidebar of a workspace's pages, but the inbox's, and the extended one of all its projects, opened beside it. */
export const ProjectAppSidebar = observer(function ProjectAppSidebar() {
  // store hooks
  const { sidebarCollapsed, toggleSidebar, sidebarPeek, toggleSidebarPeek, isAnySidebarDropdownOpen } = useAppTheme();
  const { storedValue, setValue } = useLocalStorage("sidebarWidth", SIDEBAR_WIDTH);
  // states
  const [sidebarWidth, setSidebarWidth] = useState<number>(storedValue ?? SIDEBAR_WIDTH);
  const sidebarsRef = useRef<HTMLDivElement>(null);
  const [windowWidth] = useSize();
  // routes
  const isNotificationsPath = useMatch("/:workspaceSlug/notifications") !== null;

  // A narrow window has no room for the page beside the sidebar, which closes as the page opens in one and as the
  // window's width changes there (not its height, which a phone's keyboard changes), and at a press outside it
  const isNarrow = windowWidth < 768 && !isNotificationsPath;
  useEffect(() => {
    if (isNarrow) toggleSidebar(true);
  }, [isNarrow, windowWidth, toggleSidebar]);
  useOutsideClickDetector(sidebarsRef, () => toggleSidebar(true), false, isNarrow && !sidebarCollapsed);

  // handlers
  const handleWidthChange = (width: number) => setValue(width);

  return (
    // the extended sidebar inside it too: it closes with the sidebar, and a press in it, were it outside, would close it
    // before its click
    <div ref={sidebarsRef} className="contents">
      {!isNotificationsPath && (
        <ResizableSidebar
          showPeek={sidebarPeek}
          defaultWidth={storedValue ?? 250}
          width={sidebarWidth}
          setWidth={setSidebarWidth}
          defaultCollapsed={sidebarCollapsed}
          peekDuration={1500}
          onWidthChange={handleWidthChange}
          onCollapsedChange={toggleSidebar}
          isCollapsed={sidebarCollapsed}
          toggleCollapsed={toggleSidebar}
          togglePeek={toggleSidebarPeek}
          isAnySidebarDropdownOpen={isAnySidebarDropdownOpen}
        >
          <AppSidebar />
        </ResizableSidebar>
      )}
      <ExtendedProjectSidebar />
    </div>
  );
});
