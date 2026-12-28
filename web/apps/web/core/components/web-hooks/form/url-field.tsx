/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Field, FieldDescription, FieldError, FieldLabel } from "@makeplane/propel/components/field";
import { Input, InputGroup } from "@makeplane/propel/components/input";
// nerve imports
import { useTranslation } from "@nerve/i18n";
// lib
import { useFormRefusal } from "@/hooks/use-form-refusal";

/**
 * The codes of nerve's refusals of a webhook's URL, each under its field: they name no field of the request (the
 * contract's webhook module), so they are routed by code (M8 P4 spec 2.4, form-refusal.ts).
 */
const URL_REFUSALS: Readonly<Record<string, "url">> = {
  "webhook.url_not_allowed": "url",
  "webhook.url_unresolvable": "url",
  "webhook.url_taken": "url",
};

/**
 * Shows nerve's refusal of a webhook's form: the URL's codes and validation_failed on url under the URL field
 * (underField, the form's setError), anything else (the workspace's limit, a role that may not, nerve busy) in a
 * toast, the form as it was (useFormRefusal).
 */
export function useWebhookRefusal(): (error: unknown, underField: (field: "url", message: string) => void) => void {
  return useFormRefusal(["url"], URL_REFUSALS);
}

/**
 * The URL field's one rule, the page's (M3 closeout §1: one rule per field): a URL left blank, spaces alone, is none.
 * Every other rule of a URL is nerve's, which says its refusal under the field too (useWebhookRefusal).
 */
export function useWebhookUrlRule(): { validate: (url: string) => true | string } {
  const { t } = useTranslation();
  return { validate: (url) => url.trim() !== "" || t("workspace_settings.settings.webhooks.modal.error") };
}

type Props = {
  value: string;
  onChange: (url: string) => void;
  /** The message of the rule or of nerve's refusal the field is refused by; none while it is not. */
  error: string | undefined;
};

/**
 * A webhook's URL (M8 P4 spec 2.4): a text field, typed as a URL for the keyboard alone, with none of the browser's
 * own constraints (no type="url", required or pattern), so that the page's one rule and nerve's refusals are the only
 * messages, under it (propel's FieldError, which describes it): it is invalid exactly while one shows. It has the
 * dialog's first focus (data-autofocus, Headless UI's; oxlint refuses autoFocus). What nerve takes is explained under
 * it, as far as the page may say it.
 */
export function WebhookUrlField(props: Props) {
  const { value, onChange, error } = props;
  const { t } = useTranslation();
  return (
    <Field name="url" invalid={error !== undefined}>
      <FieldLabel size="lg" inset={false}>
        {t("workspace_settings.settings.webhooks.modal.payload")}
      </FieldLabel>
      <InputGroup size="lg">
        <Input
          size="lg"
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="https://example.com/hooks/nerve"
          data-autofocus
        />
      </InputGroup>
      <FieldDescription size="lg">{t("workspace_settings.settings.webhooks.form.url_hint")}</FieldDescription>
      {error !== undefined && (
        <FieldError match size="lg">
          {error}
        </FieldError>
      )}
    </Field>
  );
}
