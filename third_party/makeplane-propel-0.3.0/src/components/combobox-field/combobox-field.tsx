import * as React from "react";

import { FieldControlContent } from "../../elements/field/field-control-content";
import { FieldLabel } from "../../elements/field/field-label";
import { FieldLabelGroup } from "../../elements/field/field-label-group";
import { FieldLabelRequiredMarker } from "../../elements/field/field-label-required-marker";
import type { FieldSize } from "../../elements/field/variants";
import { useControllableState } from "../../hooks/use-controllable-state";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  type ComboboxProps,
  ComboboxSearch,
  ComboboxSelectAll,
  ComboboxSeparator,
  ComboboxStickyList,
  ComboboxTrigger,
  type ComboboxVariant,
} from "../combobox";
import { Field } from "../field";
import { FieldDescription } from "../field/field-description";
import { FieldHelperText } from "../field/field-helper-text";

export type { ComboboxVariant };
export type { FieldSize };

export type ComboboxFieldProps<Value = string> = Omit<
  ComboboxProps<Value, true>,
  "children" | "items" | "multiple" | "onValueChange"
> & {
  /**
   * Frame look. `neutral` is the bordered field surface; `ghost` is borderless. Invalid on ghost
   * has no trigger chrome — the danger cue is the helper text below.
   *
   * @default "neutral"
   */
  variant?: ComboboxVariant;
  /** Supporting text shown below the label. */
  description?: React.ReactNode;
  /** Decorative trailing glyph inside the trigger. Omit it to show a chevron. */
  trailing?: React.ReactNode;
  /** Decorative leading element at the inline-start, e.g. `<Icon icon={Plus} tint="placeholder" />`. */
  icon?: React.ReactNode;
  /** Message rendered when no item matches. */
  empty: React.ReactNode;
  /** Error text shown below the control. */
  error?: React.ReactNode;
  /** Helper text shown below the control. Replaced by `error` when an error is set. */
  hint?: React.ReactNode;
  /** Items rendered in the popup. */
  items: readonly Value[];
  /** Visible field label. */
  label: string;
  /** Label and helper text size. */
  size: FieldSize;
  /** Shown in the trigger while nothing is selected. */
  placeholder?: string;
  /**
   * Accessible name and placeholder for the panel search field.
   *
   * @default "Search"
   */
  searchLabel?: string;
  /**
   * Label for the sticky row that selects or clears every item.
   *
   * Acts on the whole `items` list, NOT on whatever the panel search has filtered down to — so
   * pressing it while a query is active also selects the values the query hid, and the row's
   * checked / indeterminate state likewise reflects `items` rather than the visible subset. That is
   * deliberate ("all" means all), but it is the surprising half of the behaviour, so give the row a
   * label that says so if a screen's search is prominent.
   *
   * @default "Select all"
   */
  selectAllLabel?: string;
  /**
   * Called when the selection changes. Item presses pass Base UI's event `details`; Select all
   * passes only the next value.
   */
  onValueChange?: (
    value: Value[],
    details?: Parameters<NonNullable<ComboboxProps<Value, true>["onValueChange"]>>[1],
  ) => void;
};

/**
 * Ready-to-use combobox field: a closed trigger, overlay search, checkbox rows, and helper/error
 * text.
 */
export function ComboboxField<Value = string>({
  variant,
  description,
  trailing,
  icon,
  disabled,
  empty,
  error,
  hint,
  items,
  label,
  size,
  name,
  placeholder,
  required,
  searchLabel = "Search",
  selectAllLabel = "Select all",
  value,
  defaultValue,
  onValueChange,
  isItemEqualToValue,
  ...comboboxProps
}: ComboboxFieldProps<Value>) {
  // Base UI's itemToStringLabel names an object item; the rows display the same string.
  const display = (item: Value) =>
    comboboxProps.itemToStringLabel ? comboboxProps.itemToStringLabel(item) : String(item);
  // Name the trigger via `htmlFor` (not `Field.Label`) so panel Search isn't called `{label}`. The
  // overlay dialog is named by the same visible label via `aria-labelledby`.
  const labelId = React.useId();
  const triggerId = React.useId();

  const [selected, setSelected] = useControllableState<Value[]>({
    value: value === undefined ? undefined : (value ?? []),
    defaultValue: defaultValue ?? [],
  });
  const selectedValues = selected ?? [];
  const equals = isItemEqualToValue ?? Object.is;
  const allSelected =
    items.length > 0 && items.every((item) => selectedValues.some((s) => equals(item, s)));
  const someSelected = !allSelected && selectedValues.length > 0;

  return (
    <Field name={name} disabled={disabled} invalid={error != null || undefined}>
      <Combobox
        {...comboboxProps}
        multiple
        disabled={disabled}
        items={items}
        required={required}
        value={selectedValues}
        isItemEqualToValue={isItemEqualToValue}
        onValueChange={(next, details) => {
          setSelected(next);
          onValueChange?.(next, details);
        }}
      >
        <FieldLabelGroup orientation="vertical" size={size}>
          <FieldLabel id={labelId} size={size} inset={false} htmlFor={triggerId}>
            {label}
            {required ? <FieldLabelRequiredMarker>*</FieldLabelRequiredMarker> : null}
          </FieldLabel>
          {description != null ? (
            <FieldDescription size={size}>{description}</FieldDescription>
          ) : null}
        </FieldLabelGroup>
        <FieldControlContent orientation="vertical" size={size}>
          <ComboboxTrigger
            id={triggerId}
            size={size}
            variant={variant}
            placeholder={placeholder}
            icon={icon}
            trailing={trailing}
          />
          <FieldHelperText size={size} hint={hint} error={error} />
        </FieldControlContent>
        <ComboboxContent
          aria-labelledby={labelId}
          search={
            <>
              <ComboboxSearch aria-label={searchLabel} placeholder={searchLabel} />
              <ComboboxStickyList>
                <ComboboxSelectAll
                  label={selectAllLabel}
                  checked={allSelected}
                  indeterminate={someSelected}
                  disabled={disabled || items.length === 0}
                  onClick={() => {
                    const next = allSelected ? [] : [...items];
                    setSelected(next);
                    onValueChange?.(next);
                  }}
                />
                <ComboboxSeparator />
              </ComboboxStickyList>
            </>
          }
        >
          <ComboboxEmpty>{empty}</ComboboxEmpty>
          <ComboboxList>
            {(item: Value) => (
              <ComboboxItem
                key={display(item)}
                value={item}
                label={display(item)}
                selection="checkbox"
              />
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </Field>
  );
}
