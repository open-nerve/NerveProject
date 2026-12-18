import { Menu as BaseMenu } from "@base-ui/react/menu";
import { Check } from "lucide-react";
import type * as React from "react";

import {
  MenuItem as MenuItemElement,
  type MenuItemVariant,
  MenuItemContent,
  MenuItemDescription,
  MenuItemSecondaryText,
  MenuItemIndicator,
  MenuItemTitle,
  MenuItemTitleRow,
  MenuItemTrailing,
} from "../../elements/menu";

export type MenuItemProps = Omit<
  BaseMenu.Item.Props,
  "children" | "className" | "label" | "style" | "render"
> & {
  /**
   * Element the row renders as, when a `<div>` is not the right one — e.g. `render={<a href=… />}`
   * for a row that navigates. The row's own styling and menu behavior still apply. Narrower than
   * Base UI's `render`: the styled row is the graft target, so a state-aware render function has no
   * row state to receive.
   */
  render?: React.ReactElement;
  /**
   * Row look. `neutral` is the standard text hierarchy, `accent` marks the primary action, and
   * `danger` marks a destructive one.
   *
   * @default "neutral"
   */
  variant?: MenuItemVariant;
  /** Leading element before the label, e.g. `<Icon icon={Settings} tint="secondary" />`. */
  icon?: React.ReactNode;
  /** Primary row label. */
  label: string;
  /** Muted secondary line under the label. */
  description?: string;
  /** Muted text shown inline after the label. */
  secondaryText?: string;
  /** Content pinned at the row's inline end, e.g. `<Shortcut keys="⌘ K" />` or a count `<Badge />`. */
  trailing?: React.ReactElement;
  /**
   * Single-select selected state. Pass it on **every** row of a single-select list (`true` or
   * `false`) so each row reserves the leading check gutter and stays aligned; omit it entirely on
   * plain action rows, which then render no gutter.
   */
  selected?: boolean;
};

/**
 * The ready-made selectable menu row: grafts Base UI's `Menu.Item` behavior onto the styled
 * `MenuItem` and lays out a leading single-select check, an optional leading icon, the label, a
 * secondary line, and trailing content.
 */
export function MenuItem({
  variant,
  icon,
  description,
  secondaryText,
  trailing,
  selected,
  label,
  render,
  ...props
}: MenuItemProps) {
  // The taller, top-aligned row layout is implied by having a description — derived, not a prop.
  const layout = description != null ? "stacked" : "single";
  return (
    // The consumer's `render` is threaded into the styled row rather than passed to `BaseMenu.Item`:
    // this component's own `render` is what Base UI grafts onto, so a forwarded one would be
    // overwritten. `MenuItemElement` re-renders it as the final element, keeping the row's styling.
    <BaseMenu.Item
      {...props}
      render={<MenuItemElement layout={layout} variant={variant} render={render} />}
    >
      {/* A single-select list passes a real `selected` boolean on EVERY row; a plain action row
          passes none. Render the leading check gutter only for the former — and for every row, so
          each row's icon/label lines up whether or not it is checked (keepMounted-equivalent, like
          Select/Combobox's `ItemIndicator`). Base UI has no `Menu.ItemIndicator` to set the
          attribute, so `data-selected` is set here from the boolean; `itemIndicatorClass` hides the
          glyph via `not-data-selected:invisible` without collapsing the reserved column. */}
      {selected !== undefined ? (
        <MenuItemIndicator data-selected={selected ? "" : undefined}>
          <Check />
        </MenuItemIndicator>
      ) : null}
      {icon}
      <MenuItemContent>
        <MenuItemTitleRow>
          <MenuItemTitle>{label}</MenuItemTitle>
          {secondaryText != null ? (
            <MenuItemSecondaryText>{secondaryText}</MenuItemSecondaryText>
          ) : null}
        </MenuItemTitleRow>
        {description != null ? <MenuItemDescription>{description}</MenuItemDescription> : null}
      </MenuItemContent>
      {trailing != null ? <MenuItemTrailing>{trailing}</MenuItemTrailing> : null}
    </BaseMenu.Item>
  );
}
