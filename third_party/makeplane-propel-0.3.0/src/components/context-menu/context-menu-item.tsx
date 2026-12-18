import { ContextMenu as BaseContextMenu } from "@base-ui/react/context-menu";
import { Check } from "lucide-react";
import type * as React from "react";

import {
  ContextMenuItemIndicator,
  ContextMenuItemLabel,
  ContextMenuItem as ContextMenuItemElement,
  type ContextMenuItemVariant,
} from "../../elements/context-menu";

export type ContextMenuItemProps = Omit<
  BaseContextMenu.Item.Props,
  "children" | "className" | "label" | "style" | "render"
> & {
  /**
   * Row look. `neutral` is the standard text hierarchy and `danger` marks a destructive action.
   *
   * @default "neutral"
   */
  variant?: ContextMenuItemVariant;
  /** Leading element before the label, e.g. `<Icon icon={Copy} />`. */
  icon?: React.ReactNode;
  /** Primary row label. */
  label: string;
  /** Content pinned at the row's inline end, e.g. `<Shortcut keys="⌘ K" />` or a count `<Badge />`. */
  trailing?: React.ReactElement;
  /**
   * Single-select selected state. Pass it on **every** `ContextMenuItem` row of a single-select
   * list (`true` or `false`) so each row reserves the leading check gutter and stays aligned; omit
   * it entirely on plain action rows, which then render no gutter. `ContextMenuLinkItem` and
   * `ContextMenuSubmenuTrigger` have no `selected` prop or gutter of their own — mixing either into
   * the same list as selected rows leaves their labels unaligned with the checked ones.
   */
  selected?: boolean;
};

/**
 * The ready-made menu row: grafts Base UI's `Item` behavior onto the styled `ContextMenuItem` and
 * composes its region parts — a leading single-select check, an optional leading icon, the label,
 * and optional trailing content.
 */
export function ContextMenuItem({
  variant,
  icon,
  trailing,
  selected,
  label,
  ...props
}: ContextMenuItemProps) {
  return (
    <BaseContextMenu.Item {...props} render={<ContextMenuItemElement variant={variant} />}>
      {/* A single-select list passes a real `selected` boolean on EVERY row; a plain action row
          passes none. Render the leading check gutter only for the former — and for every row, so
          each row's icon/label lines up whether or not it is checked (keepMounted-equivalent, like
          Menu). Base UI has no `ContextMenu.ItemIndicator` to set the attribute, so `data-selected`
          is set here from the boolean; `itemIndicatorClass` hides the glyph via
          `not-data-selected:invisible` without collapsing the reserved column. */}
      {selected !== undefined ? (
        <ContextMenuItemIndicator data-selected={selected ? "" : undefined}>
          <Check />
        </ContextMenuItemIndicator>
      ) : null}
      {icon}
      <ContextMenuItemLabel>{label}</ContextMenuItemLabel>
      {trailing}
    </BaseContextMenu.Item>
  );
}
