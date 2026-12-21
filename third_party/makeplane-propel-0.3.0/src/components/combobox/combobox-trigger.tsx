import { Combobox as BaseCombobox } from "@base-ui/react/combobox";
import { ChevronDown } from "lucide-react";
import type * as React from "react";

import {
  type ComboboxSize,
  type ComboboxVariant,
  ComboboxTrigger as ComboboxTriggerElement,
  ComboboxValue,
} from "../../elements/combobox";
import { Icon } from "../../internal/icon";

export type ComboboxTriggerProps = Omit<
  BaseCombobox.Trigger.Props,
  "children" | "className" | "style" | "render"
> & {
  /**
   * Frame look. `neutral` is the bordered field surface; `ghost` is borderless. Invalid on ghost
   * has no trigger chrome — the danger cue is the helper text below.
   *
   * @default "neutral"
   */
  variant?: ComboboxVariant;
  /** Visual size of the trigger: height, text, and glyph sizing. Required. */
  size: ComboboxSize;
  /** Shown in the trigger while nothing is selected — Base UI's `Combobox.Value` placeholder. */
  placeholder?: React.ReactNode;
  /** Decorative leading element at the inline-start, e.g. `<Icon icon={Plus} tint="placeholder" />`. */
  icon?: React.ReactNode;
  /**
   * Decorative trailing glyph. Omit it to show a chevron (the Figma end node). This is not a nested
   * popup-trigger control — the frame itself is the `Trigger`.
   */
  trailing?: React.ReactNode;
};

/**
 * The ready-made closed-field trigger: grafts Base UI's `Trigger` onto the styled frame and shows
 * the selected value (or `placeholder`) plus a trailing chevron. Use this instead of
 * `ComboboxInputGroup` when the filter input lives in the panel (`ComboboxSearch`).
 */
export function ComboboxTrigger({
  size,
  variant,
  placeholder,
  icon,
  trailing,
  ...props
}: ComboboxTriggerProps) {
  return (
    <BaseCombobox.Trigger
      {...props}
      render={<ComboboxTriggerElement size={size} variant={variant} />}
    >
      {icon}
      <ComboboxValue>
        <BaseCombobox.Value placeholder={placeholder} />
      </ComboboxValue>
      {trailing ?? (
        <Icon tint="secondary">
          <ChevronDown aria-hidden />
        </Icon>
      )}
    </BaseCombobox.Trigger>
  );
}
