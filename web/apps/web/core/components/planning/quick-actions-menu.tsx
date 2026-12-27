/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { RefObject } from "react";
import { MoreHorizontalOutline } from "@makeplane/propel/icons";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { getIconButtonStyling } from "@nerve/propel/icon-button";
import { ContextMenu, CustomMenu, type TContextMenuItem } from "@nerve/ui";
import { cn } from "@nerve/utils";

type Props = {
  /** The cycle, the module or the view the menu is of: its button is named by it. */
  name: string;
  items: TContextMenuItem[];
  /** The row whose right-click opens the menu too; none in a view's header. */
  parentRef?: RefObject<HTMLElement | null>;
  customClassName?: string;
};

/** The menu of the quick actions of a cycle, a module or a view: by its button, and by a right-click on its row. */
export function PlanningQuickActionsMenu({ name, items, parentRef, customClassName }: Props) {
  const { t } = useTranslation();
  return (
    <>
      {parentRef && <ContextMenu parentRef={parentRef} items={items} />}
      <CustomMenu
        ariaLabel={t("common.item_options", { name })}
        customButton={<MoreHorizontalOutline className="size-4" aria-hidden="true" />}
        customButtonClassName={cn(getIconButtonStyling("tertiary", "lg"), customClassName)}
        placement="bottom-end"
        closeOnSelect
        maxHeight="lg"
      >
        {items.map((item) => (
          <CustomMenu.MenuItem
            key={item.key}
            onClick={() => item.action()}
            className={cn("flex items-center gap-2", { "text-placeholder": item.disabled }, item.className)}
            disabled={item.disabled}
          >
            {item.icon && <item.icon className={cn("h-3 w-3 flex-shrink-0", item.iconClassName)} />}
            <div>
              <h5>{item.title}</h5>
              {item.description && (
                <p className={cn("whitespace-pre-line text-tertiary", { "text-placeholder": item.disabled })}>
                  {item.description}
                </p>
              )}
            </div>
          </CustomMenu.MenuItem>
        ))}
      </CustomMenu>
    </>
  );
}
