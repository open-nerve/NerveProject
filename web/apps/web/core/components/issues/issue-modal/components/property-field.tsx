/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useId, type ReactNode } from "react";
import { Controller, type Control, type ControllerProps, type ControllerRenderProps } from "react-hook-form";
import { Field, FieldError } from "@makeplane/propel/components/field";
import type { IssueFormField, IssueFormValues } from "../types";

type Props<N extends IssueFormField> = {
  control: Control<IssueFormValues>;
  name: N;
  rules?: ControllerProps<IssueFormValues, N>["rules"];
  /** The property's control, which takes whether its value is refused, and the message that says why. */
  children: (
    field: ControllerRenderProps<IssueFormValues, N>,
    refused: { invalid: boolean; describedBy: string | undefined }
  ) => ReactNode;
  /** What else stands under it. */
  footer?: ReactNode;
};

/**
 * One of the form's properties in their row, and under it why its value is refused, by the form or by nerve: whichever
 * it is, the form says which (P7a spec 2.6, R17).
 */
export function PropertyField<N extends IssueFormField>({ control, name, rules, children, footer }: Props<N>) {
  const messageId = `${useId()}-${name}`;
  return (
    <Controller
      control={control}
      name={name}
      rules={rules}
      render={({ field, fieldState: { error } }) => (
        <Field name={name} invalid={!!error}>
          <div className="h-7">{children(field, { invalid: !!error, describedBy: error ? messageId : undefined })}</div>
          {error?.message && (
            <FieldError id={messageId} size="lg" match>
              {error.message}
            </FieldError>
          )}
          {footer}
        </Field>
      )}
    />
  );
}
