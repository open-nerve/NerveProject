/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ComponentProps, RefObject } from "react";
import { MoreHorizontalOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
import { getIconButtonStyling } from "@nerve/propel/icon-button";
import { ContextMenu, CustomMenu, type TContextMenuItem } from "@nerve/ui";
import { cn } from "@nerve/utils";

type Props = Pick<
  ComponentProps<typeof CustomMenu>,
  "customButton" | "customButtonClassName" | "maxHeight" | "menuItemsClassName" | "placement" | "portalElement"
> & {
  items: TContextMenuItem[];
  /** What the menu is named by, to those who do not see it. */
  label: string;
  /** What a right click opens the menu over, too; none where something else does. */
  parentRef?: RefObject<HTMLElement | null>;
};

/** The menu of what can be done with one thing, by its button and by a right click on it. */
export function QuickActionsMenu(props: Props) {
  const { items, label, parentRef, maxHeight = "lg", menuItemsClassName = "z-20", ...menu } = props;
  return (
    <>
      {parentRef && <ContextMenu parentRef={parentRef} items={items} />}
      <CustomMenu
        {...menu}
        ellipsis
        ariaLabel={label}
        maxHeight={maxHeight}
        menuItemsClassName={menuItemsClassName}
        closeOnSelect
      >
        {items.map((item) => (
          <CustomMenu.MenuItem
            key={item.key}
            onClick={() => {
              item.action();
            }}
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

type ItemOptionsProps = Pick<Props, "items" | "parentRef"> & {
  /** The cycle, the module or the view the menu is of: its button is named by it. */
  name: string;
  customClassName?: string;
};

/** The same menu of a cycle, a module or a view: by an icon button named by it. */
export function ItemOptionsMenu({ name, customClassName, ...menu }: ItemOptionsProps) {
  const { t } = useTranslation();
  return (
    <QuickActionsMenu
      {...menu}
      label={t("common.item_options", { name })}
      customButton={<MoreHorizontalOutline className="size-4" aria-hidden="true" />}
      customButtonClassName={cn(getIconButtonStyling("tertiary", "lg"), customClassName)}
      placement="bottom-end"
      menuItemsClassName="z-30"
    />
  );
}
