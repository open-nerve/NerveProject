/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { LeftSidePaneOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
import { isFocusStranded } from "@/lib/focus";
import { IconButton } from "@nerve/propel/icon-button";

/**
 * Gives the focus to the toggle that shows once the sidebar has opened or closed: its own, or the header's. What had it
 * goes with the sidebar (which is inert as it closes), with the page under it (inert while it is open over that) or with
 * the header's toggle, and would leave it to the page's body. A menu or a field that has taken it by then keeps it.
 */
export function focusSidebarToggle() {
  requestAnimationFrame(() => {
    if (!isFocusStranded()) return;
    document.querySelector<HTMLElement>("[data-sidebar-toggle]:not([inert] [data-sidebar-toggle])")?.focus();
  });
}

export const AppSidebarToggleButton = observer(function AppSidebarToggleButton() {
  // store hooks
  const { toggleSidebar } = useAppTheme();
  const { t } = useTranslation();

  return (
    <IconButton
      size="base"
      variant="ghost"
      icon={LeftSidePaneOutline}
      aria-label={t("aria_labels.app_sidebar.toggle")}
      data-sidebar-toggle=""
      onClick={() => {
        toggleSidebar();
        focusSidebarToggle();
      }}
    />
  );
});
