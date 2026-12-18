import type * as React from "react";

import { FieldControlContent } from "../../elements/field/field-control-content";
import type { InputSize } from "../../elements/field/variants";
import { TextAreaGroup } from "../../elements/text-area/text-area-group";
import { Field } from "../field";
import { FieldHelperText } from "../field/field-helper-text";
import { FieldLabelGroup } from "../field/field-label-group";
import { TextArea, type TextAreaProps, type TextAreaResize } from "../text-area";

export type { InputSize, TextAreaResize };

export type TextAreaFieldProps = Omit<TextAreaProps, "size" | "surface"> & {
  /** Size scale. `lg` | `xl` | `2xl`. */
  size: InputSize;
  /**
   * Native resize handle on the bordered frame. Forced to `none` when `autoResize` is set, so the
   * drag handle does not fight content-driven height.
   *
   * @default "vertical"
   */
  resize?: TextAreaResize;
  /**
   * Grow the control with its value, using the size min-height as the floor. Disables the native
   * resize handle.
   *
   * @default false
   */
  autoResize?: boolean;
  /**
   * Maximum visible lines when `autoResize` is set. Further lines scroll inside the control.
   * Unbounded when omitted.
   */
  maxRows?: number;
  /** Label text shown above the control. */
  label?: string;
  /** Marks the field required: adds a `*` asterisk and sets `required`. */
  required?: boolean;
  /** Supporting text shown directly below the label. */
  description?: React.ReactNode;
  /** Helper text shown below the control. Replaced by `error` when an error is set. */
  hint?: React.ReactNode;
  /**
   * Error text shown below the control. Overrides `hint` and marks the field invalid (danger
   * border).
   */
  error?: React.ReactNode;
};

/**
 * Multi-line text field built on Base UI `Field`, rendering the control as a `<textarea>`. Vertical
 * layout only. `autoResize` grows the control with its value and disables the native resize
 * handle.
 */
export function TextAreaField({
  size,
  name,
  label,
  required,
  description,
  hint,
  error,
  disabled,
  resize,
  autoResize = false,
  ...controlProps
}: TextAreaFieldProps) {
  return (
    <Field name={name} disabled={disabled} invalid={error != null || undefined}>
      <FieldLabelGroup
        size={size}
        required={required}
        label={label}
        description={description}
        orientation="vertical"
      />
      <FieldControlContent orientation="vertical" size={size}>
        <TextAreaGroup resize={autoResize ? "none" : resize}>
          <TextArea
            required={required}
            size={size}
            surface="field"
            autoResize={autoResize}
            {...controlProps}
          />
        </TextAreaGroup>
        <FieldHelperText size={size} hint={hint} error={error} />
      </FieldControlContent>
    </Field>
  );
}
