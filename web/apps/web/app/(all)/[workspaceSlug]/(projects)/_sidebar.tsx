/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import { useLocation } from "react-router";
import { SIDEBAR_WIDTH } from "@nerve/constants";
import { useLocalStorage } from "@nerve/hooks";
import { useTranslation } from "@nerve/i18n";
// components
import { RegionErrorBoundary } from "@/components/common/region-error-boundary";
import { isInOverlay } from "@/components/power-k/core/shortcut-handler";
import { ResizableSidebar } from "@/components/sidebar/resizable-sidebar";
import { focusSidebarToggle } from "@/components/sidebar/sidebar-toggle-button";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
import useKeypress from "@/hooks/use-keypress";
// local imports
import { ExtendedProjectSidebar } from "./extended-project-sidebar";
import { AppSidebar } from "./sidebar";

/**
 * The sidebar of a workspace's pages, and the extended one of all its projects, opened beside it. On a narrow window they
 * lie over the page, with a scrim over all the rest of the window: a press on it, or Escape, closes them and nothing else,
 * and they close as another page is gone to.
 */
export const ProjectAppSidebar = observer(function ProjectAppSidebar() {
  // store hooks
  const { closeNarrowSidebar, isWindowNarrow, sidebarCollapsed, toggleSidebar } = useAppTheme();
  const { storedValue, setValue } = useLocalStorage("sidebarWidth", SIDEBAR_WIDTH);
  // translation
  const { t } = useTranslation();
  // states
  const [sidebarWidth, setSidebarWidth] = useState<number>(storedValue ?? SIDEBAR_WIDTH);
  // routes
  const { pathname } = useLocation();
  // derived values
  const isOpenOverPage = isWindowNarrow && !sidebarCollapsed;

  // handlers
  const handleWidthChange = (width: number) => setValue(width);

  // Its own links close it as they are pressed, one to the page shown already too. This is for the other ways to a page:
  // a dialog opened from it, the palette, the browser's Back. As the cleanup, it closes it too as it goes itself, to a page
  // with none (the settings, the inbox): the next page that has it shows it closed from the first, not open and closing.
  useEffect(() => closeNarrowSidebar, [pathname, closeNarrowSidebar]);

  // Listened for here, not by the scrim: the layout's listener is added before the page's own, so a work item's peek open
  // under the sidebar finds the Escape taken, and stays.
  useKeypress("Escape", (event) => {
    const from = event.target instanceof Element ? event.target : null;
    // an open menu, list or dialog has its own Escape, and so has the line that names a folder of the favorites
    const isTaken = event.defaultPrevented || isInOverlay(from) || from?.closest("#main-sidebar form");
    if (!isOpenOverPage || isTaken) return;
    event.preventDefault();
    closeNarrowSidebar();
    // a control of the page's keeps the focus it has
    if (from?.closest("#main-sidebar, #extended-project-sidebar-toggle")) focusSidebarToggle();
  });

  return (
    <>
      {isOpenOverPage && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={t("aria_labels.app_sidebar.close")}
          // under both sidebars, which are of the same z and come after it; above the app's top bar, of z-[27]
          className="fixed inset-0 z-[28] animate-fade-in cursor-default bg-backdrop"
          onClick={() => {
            closeNarrowSidebar();
            focusSidebarToggle();
          }}
          // by this a work item's peek open under it knows the press for the sidebar's, and stays open
          // (use-peek-overview-outside-click.tsx). To all else it is a press outside: so the line that names a folder in
          // the sidebar is cancelled, which on a phone has no other way out
          data-sidebar-scrim
        />
      )}
      <ResizableSidebar
        width={sidebarWidth}
        setWidth={setSidebarWidth}
        onWidthChange={handleWidthChange}
        isCollapsed={sidebarCollapsed}
        isOverPage={isWindowNarrow}
        toggleCollapsed={toggleSidebar}
      >
        <RegionErrorBoundary>
          <AppSidebar />
        </RegionErrorBoundary>
      </ResizableSidebar>
      <RegionErrorBoundary>
        <ExtendedProjectSidebar />
      </RegionErrorBoundary>
    </>
  );
});
