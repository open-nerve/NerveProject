/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect } from "react";
import { observer } from "mobx-react";
import { Controller, useForm } from "react-hook-form";
// nerve imports
import { Field, FieldError } from "@makeplane/propel/components/field";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { LABEL_COLOR_OPTIONS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import type { Label } from "@nerve/api-client";
import { Popover } from "@nerve/ui";
// components
import { ColorPicker } from "@/components/common/color-picker";
import { useUnsentForm } from "@/components/common/leave-guard";
// lib
import { randomLabelColor } from "@/lib/random-label-color";
import { useRefusedFocus } from "@/lib/refused-focus";
// local imports
import { useLabelChanges, type LabelUnderField } from "./use-label-changes";

/** What the form edits and sends, a creation (at the top) or a change alike: nerve's LabelUpdate takes no others. */
type TLabelFormValues = Pick<Label, "name" | "color">;

type TCreateUpdateLabelInlineProps = {
  /** The project a label created goes in. */
  projectId: string;
  /** The label the form changes; none, a creation. */
  labelToUpdate?: Label;
  /** Closes the form: by Cancel, or once nerve has made the label or the change. */
  onClose: () => void;
};

export const CreateUpdateLabelInline = observer(function CreateUpdateLabelInline(props: TCreateUpdateLabelInlineProps) {
  const { projectId, labelToUpdate, onClose } = props;
  // form info
  const {
    handleSubmit,
    control,
    setError,
    formState: { errors, isSubmitting, submitCount, isDirty },
    watch,
    setFocus,
  } = useForm<TLabelFormValues>({
    // a change starts from the label's name and colour as nerve holds them (none, for a label made without one), a
    // creation from no name and a colour at random
    defaultValues: labelToUpdate
      ? { name: labelToUpdate.name, color: labelToUpdate.color }
      : { name: "", color: randomLabelColor() },
    shouldFocusError: false,
  });
  // the first field refused takes the focus once its message shows (useRefusedFocus), not react-hook-form's before
  const formRef = useRefusedFocus<HTMLDivElement>(submitCount);
  useUnsentForm(isDirty, { isSending: isSubmitting });

  const { t } = useTranslation();
  const { create, update } = useLabelChanges();

  // Busy until the page has followed nerve's answer: the form closes once nerve has made the label or the change,
  // and stays with what it holds when nerve refuses it, the reason under the name or in a toast.
  const handleFormSubmit = (formData: TLabelFormValues) => {
    const underField: LabelUnderField = (field, message) => setError(field, { type: "server", message });
    return labelToUpdate
      ? update(labelToUpdate.id, formData, underField, onClose)
      : create(projectId, formData, underField, onClose);
  };

  // the name has the focus once the form shows
  useEffect(() => {
    setFocus("name");
  }, [setFocus]);

  // the name's field holds the whole row, so that its message, under the row, is the name's description (FieldError)
  return (
    <Field name="name" invalid={Boolean(errors.name)}>
      <div ref={formRef} className="flex w-full scroll-m-8 items-center gap-2 bg-surface-1">
        <div className="flex-shrink-0">
          <Popover
            popoverClassName="z-10"
            popperPosition="bottom-start"
            buttonAriaLabel={t("common.color")}
            buttonClassName="flex items-center"
            button={
              // a label without a colour shown as the list shows it (label-name.tsx)
              <span className="h-4 w-4 rounded-full" style={{ backgroundColor: watch("color") || "#000" }} />
            }
            panelClassName="mt-3 px-2 sm:px-0"
          >
            <Controller
              name="color"
              control={control}
              render={({ field: { value, onChange } }) => (
                <ColorPicker colors={LABEL_COLOR_OPTIONS} color={value} onChange={(picked) => onChange(picked.hex)} />
              )}
            />
          </Popover>
        </div>
        <div className="flex flex-1 flex-col justify-center">
          <Controller
            control={control}
            name="name"
            rules={{
              required: t("project_settings.labels.label_title_is_required"),
              maxLength: {
                value: 255,
                message: t("project_settings.labels.label_max_char"),
              },
            }}
            render={({ field: { value, onChange, ref: inputRef } }) => (
              <InputGroup size="2xl">
                <Input
                  size="2xl"
                  id="labelName"
                  name="name"
                  type="text"
                  value={value}
                  onChange={onChange}
                  ref={inputRef}
                  placeholder={t("project_settings.labels.label_title")}
                />
              </InputGroup>
            )}
          />
        </div>
        <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
          {t("cancel")}
        </Button>
        <Button
          variant="primary"
          onClick={(e) => {
            e.preventDefault();
            void handleSubmit(handleFormSubmit)();
          }}
          loading={isSubmitting}
        >
          {labelToUpdate ? (isSubmitting ? t("updating") : t("update")) : isSubmitting ? t("adding") : t("add")}
        </Button>
      </div>
      {errors.name?.message && (
        // under the name, past the colour's button
        <div className="p-0.5 pl-8">
          <FieldError match size="xl">
            {errors.name.message}
          </FieldError>
        </div>
      )}
    </Field>
  );
});
