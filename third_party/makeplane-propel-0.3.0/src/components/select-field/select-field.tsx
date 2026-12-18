import { Select as BaseSelect } from "@base-ui/react/select";
import type * as React from "react";

import { FieldLabelGroup } from "../../elements/field/field-label-group";
import type { FieldSize } from "../../elements/field/variants";
import type { SelectTriggerVariant } from "../../elements/select/index";
import { Field, FieldDescription, FieldLabel } from "../field";
import { FieldHelperText } from "../field/field-helper-text";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectList,
  SelectTrigger,
  type SelectProps,
} from "../select";

export type { FieldSize } from "../../elements/field/variants";

export type SelectFieldOption = {
  label: string;
  value: string;
};

export type SelectFieldProps = Omit<SelectProps<string>, "children" | "items"> & {
  /**
   * Supporting text shown below the label, above the trigger. Always shown, alongside
   * `hint`/`error`.
   */
  description?: React.ReactNode;
  /** Error text shown below the control. */
  error?: React.ReactNode;
  /** Helper text shown below the control. Replaced by `error` when an error is set. */
  hint?: React.ReactNode;
  /** Element shown before the value, e.g. `<Icon icon={Server} tint="placeholder" />`. */
  icon?: React.ReactNode;
  /** Visible field label. */
  label: string;
  /** Marks the field required: adds a `*` asterisk and sets `required`. */
  required?: boolean;
  /** Label and helper text size. */
  size: FieldSize;
  /**
   * Figma "Prominence": `secondary` is the bordered trigger, `ghost` drops its border and fill.
   *
   * @default "secondary"
   */
  variant?: SelectTriggerVariant;
  /** Options rendered in the popup. */
  options: readonly SelectFieldOption[];
};

/** Ready-to-use select field with label, trigger, popup options, and helper/error text. */
export function SelectField({
  description,
  disabled,
  error,
  hint,
  icon,
  label,
  required,
  size,
  variant,
  name,
  options,
  ...selectProps
}: SelectFieldProps) {
  return (
    <Field name={name} disabled={disabled} invalid={error != null || undefined}>
      <Select disabled={disabled} items={options} required={required} {...selectProps}>
        {/* Graft Base UI's select-label association onto the shared, size-scaled `FieldLabel`
            (md=body-xs) so the label matches the other field wrappers (input/combobox/autocomplete)
            — the picker's own fixed-14px `SelectLabel` rendered it a step too large. Elements
            `FieldLabelGroup` (not the ready-made helper) keeps that graft and the tighter
            title→description gap. */}
        <FieldLabelGroup orientation="vertical" size={size}>
          <BaseSelect.Label render={<FieldLabel size={size} inset={false} required={required} />}>
            {label}
          </BaseSelect.Label>
          {description != null ? (
            <FieldDescription size={size}>{description}</FieldDescription>
          ) : null}
        </FieldLabelGroup>
        <SelectTrigger size={size} variant={variant} icon={icon} />
        <SelectContent alignItemWithTrigger={false}>
          <SelectList>
            {/* Figma's popup rows stay a fixed size across every trigger size — only the
                trigger/label/helper text scale with `size`. */}
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value} size="lg" label={option.label} />
            ))}
          </SelectList>
        </SelectContent>
        <FieldHelperText size={size} hint={hint} error={error} />
      </Select>
    </Field>
  );
}
