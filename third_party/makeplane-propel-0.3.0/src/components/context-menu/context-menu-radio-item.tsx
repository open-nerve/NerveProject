import { ContextMenu as BaseContextMenu } from "@base-ui/react/context-menu";
import { Circle } from "lucide-react";
import type * as React from "react";

import {
  ContextMenuItemLabel,
  type ContextMenuItemVariant,
  ContextMenuRadioItem as ContextMenuRadioItemElement,
  ContextMenuRadioItemIndicator,
} from "../../elements/context-menu";

export type ContextMenuRadioItemProps = Omit<
  BaseContextMenu.RadioItem.Props,
  "children" | "className" | "label" | "style" | "render"
> & {
  /**
   * Row look. `neutral` is the standard text hierarchy and `danger` marks a destructive action.
   *
   * @default "neutral"
   */
  variant?: ContextMenuItemVariant;
  /** Leading element after the radio dot, e.g. `<Icon icon={AlignLeft} />`. */
  icon?: React.ReactNode;
  /** Primary row label. */
  label: string;
  /** Content pinned at the row's inline end, e.g. `<Shortcut keys="⌘ K" />` or a count `<Badge />`. */
  trailing?: React.ReactElement;
};

/**
 * The ready-made single-select context-menu row: grafts Base UI's `RadioItem` behavior onto the
 * styled row and bakes a kept-mounted radio dot. Wrap rows in a `ContextMenuRadioGroup` carrying
 * `value`/`onValueChange`; the dot reads the selected state from context.
 */
export function ContextMenuRadioItem({
  variant,
  icon,
  trailing,
  label,
  ...props
}: ContextMenuRadioItemProps) {
  return (
    <BaseContextMenu.RadioItem
      {...props}
      render={<ContextMenuRadioItemElement variant={variant} />}
    >
      <BaseContextMenu.RadioItemIndicator keepMounted render={<ContextMenuRadioItemIndicator />}>
        <Circle aria-hidden />
      </BaseContextMenu.RadioItemIndicator>
      {icon}
      <ContextMenuItemLabel>{label}</ContextMenuItemLabel>
      {trailing}
    </BaseContextMenu.RadioItem>
  );
}
