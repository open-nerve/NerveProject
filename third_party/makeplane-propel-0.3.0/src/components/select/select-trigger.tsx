import { Select as BaseSelect } from "@base-ui/react/select";
import { ChevronDown } from "lucide-react";
import type * as React from "react";

import {
  SelectTrigger as SelectTriggerElement,
  type SelectTriggerSize,
  type SelectTriggerVariant,
  SelectValue,
} from "../../elements/select";
import { Icon as IconSlot } from "../../internal/icon";

export type SelectTriggerProps = Omit<
  BaseSelect.Trigger.Props,
  "children" | "className" | "render" | "style"
> & {
  /** Visual size of the trigger: controls its height, text, and icon size. Required. */
  size: SelectTriggerSize;
  /**
   * Figma "Prominence": `secondary` is the bordered surface, `ghost` drops the border and fill.
   *
   * @default "secondary"
   */
  variant?: SelectTriggerVariant;
  /** Shown in the trigger while nothing is selected — Base UI's `Select.Value` placeholder. */
  placeholder?: React.ReactNode;
  /** Element shown before the value, e.g. `<Icon icon={Server} tint="placeholder" />`. */
  icon?: React.ReactNode;
};

/**
 * The ready-made select trigger: grafts Base UI's `Select.Trigger` behavior onto the styled trigger
 * and bakes its anatomy — an optional leading icon, the selected value (Base UI's `Select.Value`
 * grafted onto `SelectValue`), and the owned chevron indicator. Children are baked, so the prop is
 * omitted.
 */
export function SelectTrigger({ size, variant, placeholder, icon, ...props }: SelectTriggerProps) {
  return (
    <BaseSelect.Trigger {...props} render={<SelectTriggerElement size={size} variant={variant} />}>
      {icon}
      <BaseSelect.Value render={<SelectValue />} placeholder={placeholder} />
      <IconSlot tint="secondary">
        <ChevronDown aria-hidden />
      </IconSlot>
    </BaseSelect.Trigger>
  );
}
