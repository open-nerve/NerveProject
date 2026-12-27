/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef } from "react";
import { Link } from "react-router";
import type { ProjectNavigation } from "@nerve/api-client";
import { DefaultTabOutline, UnpinOutline } from "@makeplane/propel/icons";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { TabNavigationItem } from "@nerve/propel/tab-navigation";
import type { TContextMenuItem } from "@nerve/ui";
import { ContextMenu } from "@nerve/ui";
// local imports
import type { TNavigationItem } from "./tab-navigation-root";
import type { TTabChanges } from "./use-tab-preferences";

export type TTabNavigationVisibleItemProps = {
  item: TNavigationItem;
  isActive: boolean;
  navigation: ProjectNavigation;
  /** The tab bar's changes; none until the caller's tab bar is fetched, and the tab then has no menu. */
  changes: TTabChanges | undefined;
  itemRef?: (el: HTMLDivElement | null) => void;
};

// the item the pointer is over or the keyboard is on: the first has the focus from the start, but a pointer's menu
// marks none until the pointer comes to one
const ITEM_CLASS =
  "cursor-pointer rounded-xs px-2 outline-none transition-colors hover:bg-surface-2 hover:text-primary focus:bg-transparent focus-visible:bg-surface-2 focus-visible:text-primary";

/** A tab of a project's header, whose menu (a right click, a long press) sets the project to open on it, or hides it. */
export function TabNavigationVisibleItem({
  item,
  isActive,
  navigation,
  changes,
  itemRef,
}: TTabNavigationVisibleItemProps) {
  const { t } = useTranslation();
  const tabRef = useRef<HTMLDivElement>(null);
  const isDefault = item.key === navigation.default_tab;
  const link = (
    <Link key={`${item.key}-${isActive ? "active" : "inactive"}`} to={item.href}>
      <TabNavigationItem isActive={isActive}>
        <span>{t(item.i18n_key)}</span>
      </TabNavigationItem>
    </Link>
  );
  const menuItems = ({ toggleDefault, hide }: TTabChanges): TContextMenuItem[] => [
    {
      key: "default",
      title: t(isDefault ? "tab_navigation.clear_default" : "tab_navigation.set_as_default"),
      icon: DefaultTabOutline,
      iconClassName: "shrink-0",
      className: ITEM_CLASS,
      action: () => toggleDefault(item.key),
    },
    {
      key: "hide",
      title: t("tab_navigation.hide_in_more_menu"),
      icon: UnpinOutline,
      iconClassName: "shrink-0",
      className: ITEM_CLASS,
      action: () => hide(item.key),
    },
  ];

  return (
    <div className="relative flex h-full items-center transition-all duration-300">
      {isActive && (
        <span className="absolute bottom-0 left-1/2 h-0.5 w-[80%] -translate-x-1/2 rounded-t-md bg-(--text-color-icon-primary) transition-all duration-300" />
      )}
      <div key={`${item.key}-measure`} ref={itemRef}>
        {/* its own menu in place of the browser's for a link held down (Safari's callout) */}
        <div ref={tabRef} className={changes && "[-webkit-touch-callout:none]"}>
          {link}
        </div>
        {changes && (
          <ContextMenu
            parentRef={tabRef}
            items={menuItems(changes)}
            longPress
            panelClassName="mt-1 min-w-32 overflow-hidden border border-subtle p-1 shadow-md"
          />
        )}
      </div>
    </div>
  );
}
