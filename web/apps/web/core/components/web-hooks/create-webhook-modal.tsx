/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useLayoutEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Switch } from "@makeplane/propel/components/switch";
// nerve imports
import type { WebhookCreate } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { EModalPosition, EModalWidth, ModalCore, ModalTitle } from "@nerve/ui";
// hooks
import { useWebhooks } from "@/hooks/store/use-webhooks";
import useKeypress from "@/hooks/use-keypress";
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
// lib
import { followInSession } from "@/lib/in-session";
import { useRefusedFocus } from "@/lib/refused-focus";
// local imports
import { NO_EVENT_KINDS, WebhookEventSwitches, type WebhookEventKinds } from "./form/event-switches";
import { WebhookUrlField, useWebhookRefusal, useWebhookUrlRule } from "./form/url-field";
import { WebhookSecretPanel } from "./secret-panel";

type Props = {
  isOpen: boolean;
  onClose: () => void;
};

/**
 * The dialog that creates a webhook in the workspace the route names (M8 P4 spec 2.4). The list page keeps it mounted:
 * what it holds, the new webhook's secret above all, is its content's (CreateWebhookDialog), which goes as it closes
 * (ModalCore unmounts what is inside its panel alone), so that an opening starts with an empty form and no secret.
 * Closed, it gives the focus back to what opened it.
 */
export function CreateWebhookModal(props: Props) {
  const { isOpen, onClose } = props;
  return (
    <ModalCore isOpen={isOpen} dismiss={onClose} position={EModalPosition.TOP} width={EModalWidth.XXL}>
      <CreateWebhookDialog onClose={onClose} />
    </ModalCore>
  );
}

/** Where a form says a message of nerve's refusal: under the URL (its setError). */
type UnderField = (field: "url", message: string) => void;

type DialogProps = {
  onClose: () => void;
};

/**
 * The dialog's content, for one opening: the form, and once nerve has created the webhook, its secret (M8 P4 spec R3),
 * which only the secret's Close closes. Refused, the form stays with what it holds, nerve's reason under the URL or in
 * a toast. The create's answer is followed only in the session it was sent in (followInSession, v0 design 7.7) and in
 * its phase, which moves on as the dialog closes and as it unmounts: a create answered once the tab is another
 * account's, or once its dialog closed, draws no secret. While the create is out, nothing closes the form.
 */
function CreateWebhookDialog(props: DialogProps) {
  const { onClose } = props;
  const { t } = useTranslation();
  const workspace = useRouteWorkspace();
  const { createWebhook } = useWebhooks();
  const showRefusal = useWebhookRefusal();
  const [busy, setBusy] = useState(false);
  const out = useRef(false);
  // The secret of the webhook created: here alone, while the dialog shows it.
  const [secret, setSecret] = useState<string | null>(null);
  const phase = useRef(0);
  useLayoutEffect(
    () => () => {
      phase.current += 1;
    },
    []
  );

  const close = () => {
    phase.current += 1;
    onClose();
  };
  // The form closes on Escape, but while its create is out; the secret's screen does not (only its Close does).
  useKeypress("Escape", () => {
    if (secret === null && !out.current) close();
  });

  const create = async (data: WebhookCreate, underField: UnderField) => {
    if (!workspace || out.current) return;
    out.current = true;
    setBusy(true);
    const opening = phase.current;
    await followInSession(() => createWebhook(workspace.slug, data), {
      done: (created) => {
        if (phase.current === opening) setSecret(created.secret);
      },
      failed: (error) => {
        if (phase.current === opening) showRefusal(error, underField);
      },
    });
    out.current = false;
    if (phase.current === opening) setBusy(false);
  };

  if (secret !== null)
    return (
      <WebhookSecretPanel
        title={t("workspace_settings.settings.webhooks.created.title")}
        secret={secret}
        onClose={close}
      />
    );
  return <CreateWebhookForm busy={busy} onSubmit={create} onCancel={close} />;
}

/** What the form holds: the URL, the kinds of events, and whether the webhook is on. */
type FormValues = { url: string; events: WebhookEventKinds; is_active: boolean };
const DEFAULTS: FormValues = { url: "", events: NO_EVENT_KINDS, is_active: true };

type FormProps = {
  /** Whether the create is out: the form is not cancelled until nerve has answered. */
  busy: boolean;
  /** Creates the webhook the form holds; settles once the dialog has followed nerve's answer. */
  onSubmit: (data: WebhookCreate, underField: UnderField) => Promise<void>;
  onCancel: () => void;
};

/**
 * A new webhook's form: its URL (one rule, WebhookUrlField's), the five kinds of events, all off (nerve's default),
 * and whether it is on, on. It sends each of them, the contract's fields; a field refused takes the focus
 * (useRefusedFocus).
 */
function CreateWebhookForm(props: FormProps) {
  const { busy, onSubmit, onCancel } = props;
  const { t } = useTranslation();
  const urlRule = useWebhookUrlRule();
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, submitCount },
  } = useForm<FormValues>({ defaultValues: DEFAULTS, shouldFocusError: false });
  const formRef = useRefusedFocus<HTMLFormElement>(submitCount);
  const underField: UnderField = (field, message) => setError(field, { type: "server", message });
  const submit = ({ url, events, is_active }: FormValues) => onSubmit({ url, ...events, is_active }, underField);

  return (
    <form ref={formRef} onSubmit={(event) => void handleSubmit(submit)(event)}>
      <div className="space-y-5 p-5">
        <ModalTitle className="text-18 font-medium text-secondary">
          {t("workspace_settings.settings.webhooks.modal.title")}
        </ModalTitle>
        <Controller
          control={control}
          name="url"
          rules={urlRule}
          render={({ field: { value, onChange } }) => (
            <WebhookUrlField value={value} onChange={onChange} error={errors.url?.message} />
          )}
        />
        <Controller
          control={control}
          name="events"
          render={({ field: { value, onChange } }) => <WebhookEventSwitches value={value} onChange={onChange} />}
        />
      </div>
      <div className="flex items-center justify-between gap-2 border-t-[0.5px] border-subtle px-5 py-4">
        <Controller
          control={control}
          name="is_active"
          render={({ field: { value, onChange } }) => (
            <div className="flex items-center gap-2">
              <Switch
                size="sm"
                checked={value}
                onCheckedChange={onChange}
                aria-label={t("workspace_settings.settings.webhooks.form.active")}
              />
              <span className="text-13">{t("workspace_settings.settings.webhooks.form.active")}</span>
            </div>
          )}
        />
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="lg" onClick={onCancel} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" size="lg" type="submit" loading={busy}>
            {t("common.create")}
          </Button>
        </div>
      </div>
    </form>
  );
}
