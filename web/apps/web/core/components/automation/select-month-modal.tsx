/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
// react-hook-form
import { Controller, useForm } from "react-hook-form";
import { Field, FieldError } from "@makeplane/propel/components/field";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { Button } from "@nerve/propel/button";
import type { ProjectUpdate } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
// ui
import { EModalPosition, EModalWidth, ModalCore, ModalTitle } from "@nerve/ui";
// lib
import { useRefusedFocus } from "@/lib/refused-focus";
// types
/** The auto-archiving's range, as ProjectUpdate takes it: a number of months. */
type TArchiveIn = Pick<ProjectUpdate, "archive_in">;
type FormProps = {
  /** The months the project has, on which the form opens. */
  months: number;
  /** Whether the range sent is out. */
  busy: boolean;
  onSubmit: (formData: TArchiveIn) => Promise<void>;
  onCancel: () => void;
};

/** The range's form, which holds what is typed as long as the modal is open. */
function MonthsForm({ months, busy, onSubmit, onCancel }: FormProps) {
  const { t } = useTranslation();
  const {
    formState: { errors, submitCount },
    handleSubmit,
    control,
  } = useForm<TArchiveIn>({
    defaultValues: { archive_in: months },
    shouldFocusError: false,
  });
  // the first field refused takes the focus once its message shows (useRefusedFocus), not react-hook-form's before
  const formRef = useRefusedFocus<HTMLFormElement>(submitCount);

  return (
    <form ref={formRef} onSubmit={handleSubmit(onSubmit)}>
      <div>
        <ModalTitle className="text-16 leading-6 font-medium text-primary">
          {t("common.customize_time_range")}
        </ModalTitle>
        <div className="mt-8 flex items-center gap-2">
          <div className="flex w-full flex-col justify-center gap-1">
            <Controller
              control={control}
              name="archive_in"
              rules={{
                required: true,
                min: 1,
                max: 12,
              }}
              render={({ field: { value, onChange, ref } }) => (
                <div className="relative flex w-full flex-col justify-center gap-1">
                  <Field name="archive_in" invalid={Boolean(errors.archive_in)}>
                    <InputGroup size="2xl">
                      <Input
                        size="2xl"
                        id="archive_in"
                        name="archive_in"
                        // text with a numeric keypad, digits only, so that the form's rule (1 to 12) is the field's
                        // only one: a number input's own range would stop the form before it, and Base UI would read
                        // the field invalid on Enter with no message
                        type="text"
                        inputMode="numeric"
                        value={value ?? ""}
                        // the field holds a whole number, which nerve's ProjectUpdate takes; none while it is empty
                        onChange={(event) => {
                          const digits = event.target.value.replace(/\D/g, "");
                          onChange(digits === "" ? undefined : Number(digits));
                        }}
                        ref={ref}
                        placeholder={t("project_settings.automations.auto-archive.months_placeholder")}
                      />
                    </InputGroup>
                    {errors.archive_in && (
                      <FieldError match size="xl">
                        {t("project_settings.automations.auto-archive.months_range")}
                      </FieldError>
                    )}
                  </Field>
                  <span className="absolute top-2.5 right-8 text-13 text-secondary">
                    {t("project_settings.automations.auto-archive.months")}
                  </span>
                </div>
              )}
            />
          </div>
        </div>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" size="lg" onClick={onCancel} disabled={busy}>
          {t("cancel")}
        </Button>
        <Button variant="primary" size="lg" type="submit" loading={busy}>
          {busy ? t("updating") : t("update")}
        </Button>
      </div>
    </form>
  );
}

type Props = {
  isOpen: boolean;
  /** The months the project has. */
  months: number;
  handleClose: () => void;
  /** Sends the range; calls done once nerve has made it, and settles once the page has followed it. */
  handleChange: (formData: TArchiveIn, done: () => void) => Promise<void>;
};

export function SelectMonthModal({ months, isOpen, handleClose, handleChange }: Props) {
  // the modal waits for nerve, and cannot be closed meanwhile: it closes once nerve has made the range
  const [busy, setBusy] = useState(false);
  const submit = async (formData: TArchiveIn) => {
    setBusy(true);
    await handleChange(formData, handleClose);
    setBusy(false);
  };

  return (
    <ModalCore
      isOpen={isOpen}
      handleClose={busy ? undefined : handleClose}
      position={EModalPosition.CENTER}
      width={EModalWidth.XXL}
    >
      <MonthsForm months={months} busy={busy} onSubmit={submit} onCancel={handleClose} />
    </ModalCore>
  );
}
