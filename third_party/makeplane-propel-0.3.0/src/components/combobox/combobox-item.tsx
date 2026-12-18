import { Combobox as BaseCombobox } from "@base-ui/react/combobox";
import { Check } from "lucide-react";
import type * as React from "react";

import {
  ComboboxCheckboxItemIndicator,
  ComboboxItem as ComboboxItemElement,
  ComboboxItemContent,
  ComboboxItemControl,
  ComboboxItemTitle,
  ComboboxItemTrailing,
  type ComboboxItemVariant,
} from "../../elements/combobox";
import { ComboboxItemIndicator } from "./combobox-item-indicator";

export type { ComboboxItemVariant };

export type ComboboxItemProps = Omit<
  BaseCombobox.Item.Props,
  "children" | "className" | "label" | "style"
> & {
  /**
   * Row look. `neutral` is the standard text hierarchy, `accent` marks the primary action, and
   * `danger` marks a destructive one.
   *
   * @default "neutral"
   */
  variant?: ComboboxItemVariant;
  /**
   * Selection marker. `check` is the leading accent check used by single-select; `checkbox` is the
   * checkbox box used by multi-select (the Figma dropdown row).
   *
   * @default "check"
   */
  selection?: "check" | "checkbox";
  /**
   * Leading element shown after the selection marker, e.g. `<Icon icon={MapPin} tint="secondary"
   * />`.
   */
  icon?: React.ReactNode;
  /** Option label. */
  label: string;
  /** Content pinned at the row's inline end, e.g. a count. */
  trailing?: React.ReactElement;
};

/**
 * The ready-made option row: Base UI's `Item` behavior grafted onto the shared menu-row chrome so
 * the combobox list matches the dropdown panel. `selection="check"` reserves a leading check gutter
 * (kept mounted while unselected); `selection="checkbox"` shows the checkbox box used by
 * multi-select.
 */
export function ComboboxItem({
  variant,
  selection = "check",
  icon,
  label,
  trailing,
  ...props
}: ComboboxItemProps) {
  return (
    <BaseCombobox.Item {...props} render={<ComboboxItemElement variant={variant} />}>
      {selection === "checkbox" ? (
        <ComboboxItemControl>
          <BaseCombobox.ItemIndicator keepMounted render={<ComboboxCheckboxItemIndicator />}>
            <Check aria-hidden />
          </BaseCombobox.ItemIndicator>
        </ComboboxItemControl>
      ) : (
        <ComboboxItemIndicator />
      )}
      {icon}
      <ComboboxItemContent>
        <ComboboxItemTitle>{label}</ComboboxItemTitle>
      </ComboboxItemContent>
      {trailing != null ? <ComboboxItemTrailing>{trailing}</ComboboxItemTrailing> : null}
    </BaseCombobox.Item>
  );
}
