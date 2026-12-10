/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useRef, useState } from "react";
import { observer } from "mobx-react";
import { Switch } from "@makeplane/propel/components/switch";
// nerve imports
import type { Webhook } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { AlertModalCore } from "@nerve/ui";
// hooks
import { useWebhooks } from "@/hooks/store/use-webhooks";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
// lib
import { followInSession } from "@/lib/in-session";
// local imports
import { useTakeoverNote, useTakeoverNotice } from "./webhook-owner";

type Props = {
  webhook: Webhook;
  /**
   * Whether a caller who does not own the webhook is asked first: the list's switch, far from the page's note of what
   * a change of his does (M8 P4 spec R1).
   */
  askFirst?: boolean;
};

/**
 * Turns a webhook on or off (M8 P4 spec 2.5, v0 design 7.7): it sends the value the caller chose, never the store's
 * negated, and is not pressable while that change is out, so that two presses never send one value twice. Turning it
 * on clears its failures and the reason it was off, as nerve's answer shows. A caller who does not own it takes it
 * over by it: asked first where askFirst says, then told once more once nerve's answer made him its owner. Its
 * follow-ups are those of the session it was sent in (followInSession).
 */
export const WebhookActiveSwitch = observer(function WebhookActiveSwitch(props: Props) {
  const { webhook, askFirst = false } = props;
  const { t } = useTranslation();
  const { updateWebhook } = useWebhooks();
  const note = useTakeoverNote(webhook);
  const tookOver = useTakeoverNotice();
  const toastRefusal = useRefusalToast();
  const [busy, setBusy] = useState(false);
  const out = useRef(false);
  // the value a caller who does not own it chose, while he is asked whether to take it over
  const [asking, setAsking] = useState<boolean | null>(null);

  const send = async (chosen: boolean) => {
    if (out.current) return;
    out.current = true;
    setBusy(true);
    await followInSession(() => updateWebhook(webhook.id, { is_active: chosen }), {
      done: (answer) => tookOver(webhook, answer),
      failed: (error) => toastRefusal(error),
    });
    out.current = false;
    setBusy(false);
    setAsking(null);
  };

  return (
    <>
      <Switch
        size="sm"
        checked={webhook.is_active}
        disabled={busy}
        onCheckedChange={(chosen) => (askFirst && note !== null ? setAsking(chosen) : void send(chosen))}
        aria-label={t("workspace_settings.settings.webhooks.detail.switch", { url: webhook.url })}
      />
      {askFirst && (
        <AlertModalCore
          isOpen={asking !== null}
          handleClose={() => setAsking(null)}
          handleSubmit={() => {
            if (asking !== null) void send(asking);
          }}
          isSubmitting={busy}
          variant="primary"
          title={t("workspace_settings.settings.webhooks.takeover.title")}
          content={note}
          primaryButtonText={{
            default: t("workspace_settings.settings.webhooks.takeover.confirm"),
            loading: t("workspace_settings.settings.webhooks.takeover.confirming"),
          }}
          secondaryButtonText={t("cancel")}
        />
      )}
    </>
  );
});
