/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Menu } from "lucide-react";
import { useLocation } from "react-router";
import { useOutsideClickDetector } from "@nerve/hooks";
import { useTranslation } from "@nerve/i18n";
import { ChevronRightOutline } from "@makeplane/propel/icons";
import { IconButton } from "@nerve/propel/icon-button";

type Props = {
  /** The settings' sidebar as the menu shows it: with className, a menu's frame and height. */
  hamburgerContent: (className: string) => ReactNode;
  activePath: string;
};

export function SettingsMobileNav(props: Props) {
  const { hamburgerContent, activePath } = props;
  // states
  const [isOpen, setIsOpen] = useState(false);
  // refs
  const sidebarRef = useRef<HTMLDivElement>(null);
  // router: each move has its own key, one to the page shown too
  const { key } = useLocation();
  const { t } = useTranslation();

  // the menu would cover the page it brought the caller to
  useEffect(() => setIsOpen(false), [key]);
  useOutsideClickDetector(sidebarRef, () => setIsOpen(false));

  // The menu is the page's: it stays below the dialogs' layer (z-30), so a dialog opened over the settings covers it.
  return (
    <div className="flex items-center gap-4 border-b border-subtle px-page-x py-3 md:hidden">
      <div ref={sidebarRef} className="relative z-20 w-fit">
        {isOpen && (
          <div className="absolute top-10.5 left-0 z-20">
            {hamburgerContent("max-h-100 rounded-lg border border-subtle pb-3")}
          </div>
        )}
        <IconButton
          variant="secondary"
          className="group z-20 shrink-0"
          icon={Menu}
          aria-label={t("aria_labels.settings_menu")}
          onClick={() => setIsOpen(!isOpen)}
        />
      </div>
      {/* path */}
      <div className="flex items-center gap-2">
        <ChevronRightOutline className="size-4 text-tertiary" />
        <span className="text-13 font-medium text-secondary">{t(activePath)}</span>
      </div>
    </div>
  );
}
