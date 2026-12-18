import { Menu as BaseMenu } from "@base-ui/react/menu";
import { Circle } from "lucide-react";
import type * as React from "react";

import {
  MenuItemContent,
  MenuItemControl,
  MenuItemTrailing,
  MenuItemTitle,
  MenuItemTitleRow,
  type MenuItemVariant,
  MenuRadioItem as MenuRadioItemElement,
  MenuRadioItemIndicator,
} from "../../elements/menu";

export type MenuRadioItemProps = Omit<
  BaseMenu.RadioItem.Props,
  "children" | "className" | "label" | "style" | "render"
> & {
  /**
   * Row look. `neutral` is the standard text hierarchy, `accent` marks the primary action, and
   * `danger` marks a destructive one.
   *
   * @default "neutral"
   */
  variant?: MenuItemVariant;
  /** Leading element shown after the radio dot, e.g. `<Icon icon={Settings} tint="secondary" />`. */
  icon?: React.ReactNode;
  /** Primary row label. */
  label: string;
  /** Content pinned at the row's inline end, e.g. `<Shortcut keys="⌘ K" />` or a count `<Badge />`. */
  trailing?: React.ReactElement;
};

/**
 * The ready-made single-select menu row: grafts Base UI's `Menu.RadioItem` behavior onto the styled
 * `MenuRadioItem` and lays out the radio dot (a kept-mounted `Menu.RadioItemIndicator` grafted onto
 * `MenuRadioItemIndicator`), optional leading icon, label, and end content. Wrap rows in a
 * `MenuRadioGroup` carrying `value`/`onValueChange`; the dot reads the selected state from
 * context.
 */
export function MenuRadioItem({ variant, icon, label, trailing, ...props }: MenuRadioItemProps) {
  return (
    <BaseMenu.RadioItem {...props} render={<MenuRadioItemElement variant={variant} />}>
      <MenuItemControl>
        <BaseMenu.RadioItemIndicator keepMounted render={<MenuRadioItemIndicator />}>
          <Circle aria-hidden />
        </BaseMenu.RadioItemIndicator>
      </MenuItemControl>
      {icon}
      <MenuItemContent>
        <MenuItemTitleRow>
          <MenuItemTitle>{label}</MenuItemTitle>
        </MenuItemTitleRow>
      </MenuItemContent>
      {trailing != null ? <MenuItemTrailing>{trailing}</MenuItemTrailing> : null}
    </BaseMenu.RadioItem>
  );
}
