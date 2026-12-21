import { Combobox as BaseCombobox } from "@base-ui/react/combobox";
import { ChevronDown } from "lucide-react";
import type * as React from "react";

import {
  type ComboboxChipSize,
  type ComboboxSize,
  type ComboboxVariant,
  ComboboxChipOverflow as ComboboxChipOverflowElement,
  ComboboxChips as ComboboxChipsElement,
  ComboboxInput as ComboboxInputElement,
} from "../../elements/combobox";
import { Icon } from "../../internal/icon";
import { ComboboxChipSizeContext } from "./combobox-chip-size-context";

// The chip rung inside each frame rung: a 28/32/36/40px frame seats a 20/24/28/32px chip — always
// exactly one ladder rung down. The overflow "+N more" count is chip-scale text, so it takes the
// same mapped value.
const CHIP_SIZE: Record<ComboboxSize, ComboboxChipSize> = {
  md: "xs",
  lg: "sm",
  xl: "md",
  "2xl": "lg",
};

export type ComboboxChipsProps<Value = string> = {
  /**
   * Frame look. `neutral` is the bordered field surface; `ghost` is borderless.
   *
   * @default "neutral"
   */
  variant?: ComboboxVariant;
  /** Visual size of the chips frame: height, text, and glyph sizing. Required. */
  size: ComboboxSize;
  /** Input placeholder shown while typing to add another value. */
  placeholder?: string;
  /**
   * Cap on how many chips render inline. When more are selected, the frame collapses to a single
   * row showing the first `maxVisible` chips followed by an overflow count (the rest stay managed
   * from the popup). Omit for the default behavior — chips wrap onto new rows as the selection
   * grows.
   */
  maxVisible?: number;
  /**
   * Copy for the overflow count when `maxVisible` hides selected chips. Called with how many values
   * are hidden. Override to localize.
   *
   * @default (hiddenCount) => `+${hiddenCount} more`
   */
  overflowLabel?: (hiddenCount: number) => React.ReactNode;
  /**
   * The popup-trigger control (e.g. an `IconButton`), grafted onto Base UI's `Trigger` behavior. It
   * carries its own — localizable — `aria-label`. Omit it to show a decorative chevron (the Figma
   * end node) — the input still opens the list.
   */
  trigger?: React.ReactElement;
  /**
   * Renders one selected value as a `ComboboxChip` — the `ComboboxChips` counterpart of
   * `ComboboxList`'s item template. Set your own `key`, exactly like `ComboboxList`'s function
   * child, e.g. `(value) => <ComboboxChip key={value} label={value} remove={<... />} />`.
   */
  children: (value: Value) => React.ReactNode;
};

/**
 * The ready-made multiselect input frame — it replaces `ComboboxInputGroup` in the `multiple`
 * anatomy. Grafts Base UI's `Chips` behavior onto the styled `elements/combobox` frame, owning only
 * the frame, the selected-values loop, and `maxVisible` overflow ahead of the inline input — each
 * chip's template is the consumer's `children`, mirroring `ComboboxList`. Without `maxVisible` the
 * chips wrap onto new rows; with it the frame collapses to one row of the first `maxVisible` chips
 * plus an overflow count (`+N more` by default; pass `overflowLabel` to localize). Arrow keys move
 * focus across chips; Backspace removes.
 */
export function ComboboxChips<Value = string>({
  size,
  variant,
  placeholder,
  maxVisible,
  overflowLabel = (hiddenCount) => `+${hiddenCount} more`,
  trigger,
  children,
}: ComboboxChipsProps<Value>) {
  const layout = maxVisible != null ? "collapse" : "wrap";
  return (
    // Chips are rendered by the caller's `children`, so the frame publishes the CHIP rung
    // (one ladder step below its own) through context — see `combobox-chip-size-context`.
    <ComboboxChipSizeContext.Provider value={CHIP_SIZE[size]}>
      <BaseCombobox.Chips
        render={<ComboboxChipsElement size={size} variant={variant} layout={layout} />}
      >
        <BaseCombobox.Value>
          {(values: Value[]) => {
            const visible = maxVisible != null ? values.slice(0, maxVisible) : values;
            const hiddenCount = values.length - visible.length;
            return (
              <>
                {visible.map(children)}
                {hiddenCount > 0 ? (
                  <ComboboxChipOverflowElement size={CHIP_SIZE[size]}>
                    {overflowLabel(hiddenCount)}
                  </ComboboxChipOverflowElement>
                ) : null}
                <BaseCombobox.Input render={<ComboboxInputElement />} placeholder={placeholder} />
              </>
            );
          }}
        </BaseCombobox.Value>
        {trigger != null ? (
          <BaseCombobox.Trigger render={trigger} />
        ) : (
          <Icon tint="secondary">
            <ChevronDown aria-hidden />
          </Icon>
        )}
      </BaseCombobox.Chips>
    </ComboboxChipSizeContext.Provider>
  );
}
