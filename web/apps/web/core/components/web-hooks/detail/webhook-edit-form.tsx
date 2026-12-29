/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Controller } from "react-hook-form";
// nerve imports
import type { Webhook } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
// components
import { useUnsentForm } from "@/components/common/leave-guard";
// hooks
import { useWebhooks } from "@/hooks/store/use-webhooks";
import { useFollowingForm } from "@/hooks/use-following-form";
import { useSending } from "@/hooks/use-sending";
// lib
import { changedFields, isEmptyChange } from "@/lib/changed-fields";
import { followInSession } from "@/lib/in-session";
import { useRefusedFocus } from "@/lib/refused-focus";
// local imports
import { WebhookEventSwitches, type WebhookEventKinds } from "../form/event-switches";
import { WebhookUrlField, useWebhookRefusal, useWebhookUrlRule } from "../form/url-field";
import { useTakeoverNotice } from "./webhook-owner";

/** What the form holds: the URL, and each kind of events, a field of its own: another admin may change another. */
type FormValues = { url: string } & WebhookEventKinds;

/** The form's values of a webhook, as nerve answered it. */
const valuesOf = (webhook: Webhook): FormValues => ({
  url: webhook.url,
  project: webhook.project,
  issue: webhook.issue,
  cycle: webhook.cycle,
  module: webhook.module,
  issue_comment: webhook.issue_comment,
});

type Props = {
  /** The webhook as nerve last answered it, to this page or another of the tab's. */
  webhook: Webhook;
};

/**
 * A webhook's form on its page (M8 P4 spec 2.5, R1): its URL (one rule, WebhookUrlField's) and its five kinds of
 * events, as the store has the webhook, but for those changed here (useFollowingForm). It sends the fields changed alone
 * (a URL sent even as it is goes through nerve's checks again), and nothing while none is, which Save is not pressable
 * for: an empty change would take nothing over and change nothing. The URL is compared as the text it is: one that
 * differs only in case or its default port is sent, and nerve, normalizing it, changes nothing. Saved, it opens again
 * with nerve's answer, what was changed meanwhile still to be saved; a caller who did not own the webhook is told he
 * does now. Refused, nerve's reason about the URL is under it, which takes the focus, else in a toast; the form keeps
 * what it holds. Its follow-ups are those of the session it was sent in (followInSession).
 */
export function WebhookEditForm(props: Props) {
  const { webhook } = props;
  const { t } = useTranslation();
  const { updateWebhook } = useWebhooks();
  const showRefusal = useWebhookRefusal();
  const tookOver = useTakeoverNotice();
  const urlRule = useWebhookUrlRule();
  const { form, opened, follow } = useFollowingForm(valuesOf(webhook));
  const {
    control,
    handleSubmit,
    setError,
    setValue,
    watch,
    formState: { errors, submitCount },
  } = form;
  const formRef = useRefusedFocus<HTMLFormElement>(submitCount);
  const { sending, send } = useSending();
  const shown = watch();
  const unchanged = isEmptyChange(changedFields(opened, shown));
  useUnsentForm(!unchanged, { isSending: sending });

  const save = async (values: FormValues) => {
    const change = changedFields(opened, values);
    if (isEmptyChange(change)) return;
    await send(() =>
      followInSession(() => updateWebhook(webhook.id, change), {
        done: (answer) => {
          follow(valuesOf(answer), values);
          setToast({
            type: TOAST_TYPE.SUCCESS,
            title: t("toast.success"),
            message: t("workspace_settings.settings.webhooks.detail.saved"),
          });
          tookOver(webhook, answer);
        },
        failed: (error) => showRefusal(error, (field, message) => setError(field, { type: "server", message })),
      })
    );
  };

  return (
    <form ref={formRef} onSubmit={(event) => void handleSubmit(save)(event)} className="space-y-5">
      <Controller
        control={control}
        name="url"
        rules={urlRule}
        render={({ field: { value, onChange } }) => (
          <WebhookUrlField value={value} onChange={onChange} error={errors.url?.message} />
        )}
      />
      <WebhookEventSwitches value={shown} onChange={(kind, isOn) => setValue(kind, isOn)} />
      <Button variant="primary" size="lg" type="submit" disabled={unchanged} loading={sending}>
        {sending ? t("saving") : t("save")}
      </Button>
    </form>
  );
}
