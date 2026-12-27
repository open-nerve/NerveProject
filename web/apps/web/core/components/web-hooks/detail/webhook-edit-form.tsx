/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
// nerve imports
import type { Webhook, WebhookUpdate } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
// hooks
import { useWebhooks } from "@/hooks/store/use-webhooks";
import { useSending } from "@/hooks/use-sending";
// lib
import { followInSession } from "@/lib/in-session";
import { useRefusedFocus } from "@/lib/refused-focus";
// local imports
import { WebhookEventSwitches, type WebhookEventKinds } from "../form/event-switches";
import { WebhookUrlField, useWebhookRefusal, useWebhookUrlRule } from "../form/url-field";
import { useTakeoverNotice } from "./webhook-owner";

/** What the form holds: the URL, and the kinds of events. */
type FormValues = { url: string; events: WebhookEventKinds };

/** The form's values of a webhook, as nerve answered it. */
const valuesOf = (webhook: Webhook): FormValues => ({
  url: webhook.url,
  events: {
    project: webhook.project,
    issue: webhook.issue,
    cycle: webhook.cycle,
    module: webhook.module,
    issue_comment: webhook.issue_comment,
  },
});

/**
 * The fields of values that differ from opened, those the form opened with, as a change of a webhook (M8 P4 spec 2.5):
 * those alone, so that a field left as it was is never sent (a URL sent even as it is goes through nerve's checks
 * again). The URL is compared as the text it is: one that differs only in case or its default port is sent, and nerve,
 * normalizing it, changes nothing.
 */
function changeOf(opened: FormValues, values: FormValues): WebhookUpdate {
  const change: WebhookUpdate = values.url === opened.url ? {} : { url: values.url };
  for (const kind of Object.keys(values.events) as (keyof WebhookEventKinds)[])
    if (values.events[kind] !== opened.events[kind]) change[kind] = values.events[kind];
  return change;
}

type Props = {
  /** The webhook as nerve answered it when the page showed it: the values the form opens with. */
  webhook: Webhook;
};

/**
 * A webhook's form on its page (M8 P4 spec 2.5, R1): its URL (one rule, WebhookUrlField's) and its five kinds of
 * events, as the webhook was when it opened. It sends the fields that differ from those alone, and nothing while none
 * does, which Save is not pressable for: an empty change would take nothing over and change nothing. Saved, it opens
 * again with nerve's answer; a caller who did not own the webhook is told he does now. Refused, nerve's reason about the
 * URL is under it, which takes the focus, else in a toast; the form keeps what it holds. Its follow-ups are those of
 * the session it was sent in (followInSession).
 */
export function WebhookEditForm(props: Props) {
  const { webhook } = props;
  const { t } = useTranslation();
  const { updateWebhook } = useWebhooks();
  const showRefusal = useWebhookRefusal();
  const tookOver = useTakeoverNotice();
  const urlRule = useWebhookUrlRule();
  const [opened, setOpened] = useState(() => valuesOf(webhook));
  const {
    control,
    handleSubmit,
    setError,
    reset,
    watch,
    formState: { errors, submitCount },
  } = useForm<FormValues>({ defaultValues: opened, shouldFocusError: false });
  const formRef = useRefusedFocus<HTMLFormElement>(submitCount);
  const { sending, send } = useSending();
  const unchanged = Object.keys(changeOf(opened, watch())).length === 0;

  const save = async (values: FormValues) => {
    const change = changeOf(opened, values);
    if (Object.keys(change).length === 0) return;
    await followInSession(() => updateWebhook(webhook.id, change), {
      done: (answer) => {
        setOpened(valuesOf(answer));
        reset(valuesOf(answer));
        setToast({
          type: TOAST_TYPE.SUCCESS,
          title: t("toast.success"),
          message: t("workspace_settings.settings.webhooks.detail.saved"),
        });
        tookOver(webhook, answer);
      },
      failed: (error) => showRefusal(error, (field, message) => setError(field, { type: "server", message })),
    });
  };

  return (
    <form
      ref={formRef}
      onSubmit={(event) => void handleSubmit((values) => send(() => save(values)))(event)}
      className="space-y-5"
    >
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
      <Button variant="primary" size="lg" type="submit" disabled={unchanged} loading={sending}>
        {sending ? t("saving") : t("save")}
      </Button>
    </form>
  );
}
